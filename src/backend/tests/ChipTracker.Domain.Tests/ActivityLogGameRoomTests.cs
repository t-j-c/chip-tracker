using ChipTracker.Domain.Engine;
using ChipTracker.Domain.Entities;
using ChipTracker.Domain.Enums;
using FluentAssertions;

namespace ChipTracker.Domain.Tests;

/// <summary>
/// Phase 3: GameRoom activity log persistence tests.
/// Tests draining PendingLog to ActivityLog with sequence numbering and state versioning.
/// </summary>
public class ActivityLogGameRoomTests
{
    private static List<Player> TwoPlayers(int stack1 = 1000, int stack2 = 1000) =>
    [
        new() { PlayerId = "p1", Name = "Alice", Stack = stack1 },
        new() { PlayerId = "p2", Name = "Bob",   Stack = stack2 }
    ];

    private static ActionRequest Action(string playerId, PokerAction action, int? amount = null) =>
        new() { PlayerId = playerId, Action = action, Amount = amount };

    // ──────────────────────────────────────────────────────────────────────────
    // PushState: drain PendingLog to ActivityLog with sequencing
    // ──────────────────────────────────────────────────────────────────────────

    [Fact]
    public void PushState_TransfersEntriesFromPendingLogToActivityLog()
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        room.GameState!.PendingLog.Should().NotBeEmpty("Initial state should have HandStarted and BlindPosted entries");
        
        var pendingCount = room.GameState.PendingLog.Count;
        room.PushState();

        room.ActivityLog.Should().HaveCount(pendingCount, "All pending entries should be transferred to activity log");
        room.GameState!.PendingLog.Should().BeEmpty("PendingLog should be drained after PushState");
    }

    [Fact]
    public void PushState_AssignsSequenceNumbersToEntries()
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        room.PushState();

        room.ActivityLog.Should().AllSatisfy(entry => entry.Sequence.Should().BeGreaterThan(0));
        for (int i = 0; i < room.ActivityLog.Count; i++)
        {
            room.ActivityLog[i].Sequence.Should().Be(i + 1, "Sequence should increment from 1");
        }
    }

    [Fact]
    public void PushState_StampsCurrentStateVersion()
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        var stateVersion = 1;  // After CreateInitialState
        room.PushState();

        room.ActivityLog.Should().AllSatisfy(entry => 
            entry.StateVersion.Should().Be(stateVersion, "All entries should be stamped with current state version"));
    }

    [Fact]
    public void PushState_MultipleCalls_ContinuesSequenceNumbering()
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        
        room.PushState();
        var firstPushCount = room.ActivityLog.Count;
        var lastSequence = room.ActivityLog.Last().Sequence;

        // Perform an action to generate new pending entries
        room.GameState = GameEngine.ValidateAction(room.GameState, Action("p1", PokerAction.Call)).Value!;
        room.PushState();

        room.ActivityLog.Count.Should().BeGreaterThan(firstPushCount);
        room.ActivityLog.Last().Sequence.Should().BeGreaterThan(lastSequence, "Sequence should continue incrementing");
    }

    [Fact]
    public void ActivityLog_TrimsOldestEntriesWhenExceedingMax()
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        room.PushState();

        // Push well past the cap through the real drain path.
        var next = room.CurrentState!.Clone();
        for (var i = 0; i < GameRoom.MaxActivityLogEntries + 25; i++)
            next.PendingLog.Add(new ActivityEntry { EntryType = ActivityEntryType.PlayerAction, PlayerId = "p1", Action = PokerAction.Call });
        room.PushState(next);

        room.ActivityLog.Should().HaveCount(GameRoom.MaxActivityLogEntries);
        var lastSequence = room.NextActivitySequence - 1;
        room.ActivityLog.Last().Sequence.Should().Be(lastSequence, "the newest entry is retained");
        room.ActivityLog.First().Sequence.Should().Be(lastSequence - GameRoom.MaxActivityLogEntries + 1, "only the oldest entries are dropped");
    }

    private static GameRoom RoomWithHands(int pushes)
    {
        var room = new GameRoom { GameState = GameEngine.CreateInitialState(TwoPlayers(), smallBlind: 10, bigBlind: 20, dealerIndex: 0) };
        room.PushState();
        for (var i = 0; i < pushes; i++)
        {
            var next = room.CurrentState!.Clone();
            next.Pot += 1;
            next.PendingLog.Add(new ActivityEntry { EntryType = ActivityEntryType.PlayerAction, PlayerId = "p1", Action = PokerAction.Call });
            room.PushState(next);
        }
        return room;
    }

    [Fact]
    public void Undo_MarksOnlyEntriesOfTheUndoneState()
    {
        var room = RoomWithHands(2);
        var restoredVersion = room.StateHistory[^1].StateVersion;

        room.UndoLastAction().Should().BeTrue();

        room.CurrentState!.StateVersion.Should().Be(restoredVersion);
        room.ActivityLog.Where(e => e.IsUndone).Should().ContainSingle();
        room.ActivityLog.Where(e => e.StateVersion <= restoredVersion)
            .Should().AllSatisfy(e => e.IsUndone.Should().BeFalse());
    }

    [Fact]
    public void Undo_ThenNewAction_ThenUndo_KeepsVersionsUnique()
    {
        var room = RoomWithHands(2);
        room.UndoLastAction().Should().BeTrue();

        var next = room.CurrentState!.Clone();
        next.PendingLog.Add(new ActivityEntry { EntryType = ActivityEntryType.PlayerAction, PlayerId = "p2", Action = PokerAction.Check });
        room.PushState(next);
        room.UndoLastAction().Should().BeTrue();

        room.ActivityLog.Where(e => e.IsUndone).Should().HaveCount(2);
        room.ActivityLog.Where(e => !e.IsUndone).Should().AllSatisfy(e => e.StateVersion.Should().BeLessThanOrEqualTo(room.CurrentState!.StateVersion));
    }

    [Fact]
    public void History_IsCappedAndUndoStillWorksAfterTrimming()
    {
        var room = RoomWithHands(100);

        room.StateHistory.Should().HaveCount(GameRoom.MaxUndoHistory);

        for (var i = 0; i < GameRoom.MaxUndoHistory; i++)
            room.UndoLastAction().Should().BeTrue();
        room.UndoLastAction().Should().BeFalse();
        room.ActivityLog.Count(e => e.IsUndone).Should().Be(GameRoom.MaxUndoHistory);
    }

    [Fact]
    public void EnsureStateVersions_BackfillsLegacyRooms()
    {
        var room = new GameRoom
        {
            CurrentState = new GameState(),
            StateHistory = [new GameState(), new GameState()],
            ActivityLog = [new ActivityEntry { StateVersion = 3 }]
        };

        room.EnsureStateVersions();

        room.StateHistory.Select(s => s.StateVersion).Should().Equal(1, 2);
        room.CurrentState!.StateVersion.Should().Be(3);
        room.LatestStateVersion.Should().Be(3);
    }

    [Fact]
    public void Serialization_DoesNotDuplicateCurrentState()
    {
        var room = RoomWithHands(1);
        var json = System.Text.Json.JsonSerializer.Serialize(room);
        json.Should().NotContain("\"GameState\":");
        json.Should().NotContain("\"IsGameStarted\"");
    }
}
