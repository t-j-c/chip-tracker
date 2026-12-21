using ChipTracker.Application.DTOs;
using ChipTracker.Application.Interfaces;
using ChipTracker.Application.Queries;
using ChipTracker.Domain.Entities;
using ChipTracker.Domain.Enums;
using FluentAssertions;
using NSubstitute;

namespace ChipTracker.Application.Tests;

public class GetGameActivityLogQueryHandlerTests
{
    private readonly IRoomRepository _roomRepository;
    private readonly GetGameActivityLogQueryHandler _handler;

    public GetGameActivityLogQueryHandlerTests()
    {
        _roomRepository = Substitute.For<IRoomRepository>();
        _handler = new GetGameActivityLogQueryHandler(_roomRepository);
    }

    [Fact]
    public async Task Handle_WithValidRoomCode_ReturnsActivityLogEntries()
    {
        // Arrange
        var roomCode = "ROOM001";
        var room = new GameRoom
        {
            RoomCode = roomCode,
            ActivityLog = new List<ActivityEntry>
            {
                new() { Sequence = 1, EntryType = ActivityEntryType.HandStarted, Amount = 0 },
                new() { Sequence = 2, EntryType = ActivityEntryType.BlindPosted, PlayerId = "p1", Amount = 10 },
            }
        };

        _roomRepository.GetByRoomCodeAsync(roomCode, Arg.Any<CancellationToken>())
            .Returns(room);

        var query = new GetGameActivityLogQuery(roomCode, Limit: 10, Offset: 0, Sort: "sequence:asc");

        // Act
        var response = await _handler.Handle(query, CancellationToken.None);

        // Assert
        response.Entries.Should().HaveCount(2);
        response.Total.Should().Be(2);
        response.Entries[0].Sequence.Should().Be(1);
        response.Entries[0].EntryType.Should().Be(ActivityEntryType.HandStarted);
        response.Entries[1].Sequence.Should().Be(2);
        response.Entries[1].PlayerId.Should().Be("p1");
    }

    [Fact]
    public async Task Handle_WithPagination_ReturnsCorrectSubset()
    {
        // Arrange
        var roomCode = "ROOM001";
        var room = new GameRoom
        {
            RoomCode = roomCode,
            ActivityLog = Enumerable.Range(1, 100)
                .Select(i => new ActivityEntry { Sequence = i, EntryType = ActivityEntryType.HandStarted })
                .ToList()
        };

        _roomRepository.GetByRoomCodeAsync(roomCode, Arg.Any<CancellationToken>())
            .Returns(room);

        var query = new GetGameActivityLogQuery(roomCode, Limit: 10, Offset: 20, Sort: "sequence:asc");

        // Act
        var response = await _handler.Handle(query, CancellationToken.None);

        // Assert
        response.Entries.Should().HaveCount(10);
        response.Total.Should().Be(100);
        response.Offset.Should().Be(20);
        response.Limit.Should().Be(10);
        response.Entries[0].Sequence.Should().Be(21);  // Skip 20, take from 21
        response.Entries[9].Sequence.Should().Be(30);
    }

    [Fact]
    public async Task Handle_WithNonExistentRoom_ThrowsInvalidOperationException()
    {
        // Arrange
        var roomCode = "NONEXISTENT";
        _roomRepository.GetByRoomCodeAsync(roomCode, Arg.Any<CancellationToken>())
            .Returns((GameRoom?)null);

        var query = new GetGameActivityLogQuery(roomCode);

        // Act & Assert
        await _handler.Invoking(h => h.Handle(query, CancellationToken.None))
            .Should().ThrowAsync<InvalidOperationException>();
    }

    // ── Sorting / default newest-first paging ────────────────────────────────

    private void GivenLog(int count, string roomCode = "ROOM001", Func<int, int>? handOf = null)
    {
        var room = new GameRoom
        {
            RoomCode = roomCode,
            ActivityLog = Enumerable.Range(1, count)
                .Select(i => new ActivityEntry
                {
                    Sequence = i,
                    EntryType = ActivityEntryType.HandStarted,
                    HandNumber = handOf?.Invoke(i) ?? 1
                })
                .ToList()
        };
        _roomRepository.GetByRoomCodeAsync(roomCode, Arg.Any<CancellationToken>()).Returns(room);
    }

    private static int[] Seqs(GetGameActivityLogResponse r) => r.Entries.Select(e => e.Sequence).ToArray();

    [Fact]
    public async Task Handle_WithDefaults_ReturnsNewest50NewestFirst()
    {
        GivenLog(85);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001"), CancellationToken.None);

        Seqs(response).Should().Equal(Enumerable.Range(36, 50).Reverse());
        response.Total.Should().Be(85);
        response.Limit.Should().Be(50);
        response.Offset.Should().Be(0);
        response.Sort.Should().Be("sequence:desc");
    }

    [Fact]
    public async Task Handle_SortAsc_ReturnsOldestFirst()
    {
        GivenLog(85);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", Sort: "sequence:asc"), CancellationToken.None);

        Seqs(response).Should().Equal(Enumerable.Range(1, 50));
        response.Sort.Should().Be("sequence:asc");
    }

    [Fact]
    public async Task Handle_SortDesc_WithOffset_ReturnsOlderPage()
    {
        GivenLog(85);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", 50, 50, "sequence:desc"), CancellationToken.None);

        Seqs(response).Should().Equal(Enumerable.Range(1, 35).Reverse());
    }

    [Fact]
    public async Task Handle_SortIsCaseInsensitive_AndEchoedNormalised()
    {
        GivenLog(5);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", Sort: "SEQUENCE:ASC"), CancellationToken.None);

        Seqs(response).Should().Equal(1, 2, 3, 4, 5);
        response.Sort.Should().Be("sequence:asc");
    }

    [Theory]
    [InlineData("foo:asc")]
    [InlineData("sequence:sideways")]
    [InlineData("sequence")]
    [InlineData(":")]
    [InlineData("sequence:asc:extra")]
    public async Task Handle_WithInvalidSort_ThrowsInvalidActivitySortException(string sort)
    {
        GivenLog(5);

        await _handler.Invoking(h => h.Handle(new GetGameActivityLogQuery("ROOM001", Sort: sort), CancellationToken.None))
            .Should().ThrowAsync<InvalidActivitySortException>();
    }

    [Fact]
    public async Task Handle_WithOffsetBeyondTotal_ReturnsEmpty()
    {
        GivenLog(10);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", 50, 10), CancellationToken.None);

        response.Entries.Should().BeEmpty();
        response.Total.Should().Be(10);
    }

    [Fact]
    public async Task Handle_WithEmptyLog_ReturnsEmpty()
    {
        GivenLog(0);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001"), CancellationToken.None);

        response.Entries.Should().BeEmpty();
        response.Total.Should().Be(0);
    }

    [Fact]
    public async Task Handle_WithFewerEntriesThanLimit_ReturnsAll()
    {
        GivenLog(10);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001"), CancellationToken.None);

        Seqs(response).Should().Equal(Enumerable.Range(1, 10).Reverse());
    }

    [Fact]
    public async Task Handle_WithLimitAboveMax_ClampsToMax()
    {
        GivenLog(600);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", Limit: 10000), CancellationToken.None);

        response.Entries.Should().HaveCount(GameRoom.MaxActivityLogEntries);
        response.Limit.Should().Be(GameRoom.MaxActivityLogEntries);
        response.Entries[0].Sequence.Should().Be(600);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public async Task Handle_WithZeroOrNegativeLimit_ClampsToOne(int limit)
    {
        GivenLog(10);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", Limit: limit), CancellationToken.None);

        Seqs(response).Should().Equal(10);
        response.Limit.Should().Be(1);
    }

    [Fact]
    public async Task Handle_WithNegativeOffset_TreatedAsZero()
    {
        GivenLog(10);

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", 3, -4), CancellationToken.None);

        Seqs(response).Should().Equal(10, 9, 8);
        response.Offset.Should().Be(0);
    }

    [Fact]
    public async Task Handle_PagesDoNotOverlapOrSkip()
    {
        GivenLog(85);

        var all = new List<int>();
        for (var offset = 0; offset < 85; offset += 30)
        {
            var page = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", 30, offset, "sequence:desc"), CancellationToken.None);
            all.AddRange(Seqs(page));
        }

        all.Should().Equal(Enumerable.Range(1, 85).Reverse());
    }

    [Fact]
    public async Task Handle_AllHandsReturnedWhenLimitCoversLog()
    {
        // Mirrors the reported bug: 85 entries spanning hands 1-6, where the old default page cut off after hand 4.
        GivenLog(85, handOf: i => Math.Min(6, (i - 1) / 15 + 1));

        var response = await _handler.Handle(new GetGameActivityLogQuery("ROOM001", Limit: 500, Sort: "sequence:asc"), CancellationToken.None);

        response.Entries.Select(e => e.HandNumber).Distinct().Should().Equal(1, 2, 3, 4, 5, 6);
    }

    [Fact]
    public async Task ActivityEntryDto_GetDescription_ReturnsCorrectDescription()
    {
        // Arrange
        var entry = new ActivityEntryDto(
            Sequence: 1,
            EntryType: ActivityEntryType.PlayerAction,
            PlayerId: "p1",
            Action: PokerAction.Bet,
            Amount: 100,
            OldPhase: null,
            NewPhase: null,
            StateVersion: 1,
            IsUndone: false
        );

        // Act
        var description = entry.GetDescription();

        // Assert
        description.Should().Contain("p1");
        description.Should().Contain("bets");
        description.Should().Contain("100");
    }
}
