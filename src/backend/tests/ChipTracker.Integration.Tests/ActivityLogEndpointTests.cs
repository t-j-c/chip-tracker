using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChipTracker.Application.Interfaces;
using ChipTracker.Domain.Entities;
using ChipTracker.Domain.Enums;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace ChipTracker.Integration.Tests;

/// <summary>HTTP-level tests for GET /api/rooms/{code}/activity (sorting, paging, error mapping).</summary>
public class ActivityLogEndpointTests : IClassFixture<ActivityLogEndpointTests.Factory>
{
    private const string RoomCode = "ACT001";
    private const int EntryCount = 85;

    public class Factory : WebApplicationFactory<Program>
    {
        public Factory()
        {
            Environment.SetEnvironmentVariable("AWS_REGION", "us-east-1");
        }

        protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
        {
            builder.UseSetting("DynamoDB:UseLocal", "false");
            builder.UseSetting("RateLimiting:ReadPerMinute", "1000");
            builder.ConfigureServices(services => services.AddScoped<IRoomRepository, FakeRepo>());
        }
    }

    private class FakeRepo : IRoomRepository
    {
        public Task<GameRoom?> GetByRoomCodeAsync(string roomCode, CancellationToken ct = default)
        {
            if (roomCode != RoomCode)
                return Task.FromResult<GameRoom?>(null);

            return Task.FromResult<GameRoom?>(new GameRoom
            {
                RoomCode = roomCode,
                ActivityLog = Enumerable.Range(1, EntryCount)
                    .Select(i => new ActivityEntry { Sequence = i, EntryType = ActivityEntryType.HandStarted, HandNumber = (i - 1) / 15 + 1 })
                    .ToList()
            });
        }

        public Task SaveAsync(GameRoom room, CancellationToken ct = default) => Task.CompletedTask;
        public Task<bool> TryCreateAsync(GameRoom room, CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> ExistsAsync(string roomCode, CancellationToken ct = default) => Task.FromResult(roomCode == RoomCode);
    }

    private readonly Factory _factory;
    public ActivityLogEndpointTests(Factory factory) => _factory = factory;

    private static int[] Sequences(JsonElement body) =>
        body.GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("sequence").GetInt32()).ToArray();

    [Fact]
    public async Task Get_WithNoParams_ReturnsNewest50NewestFirst()
    {
        var response = await _factory.CreateClient().GetAsync($"/api/rooms/{RoomCode}/activity");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Sequences(body).Should().Equal(Enumerable.Range(36, 50).Reverse());
        body.GetProperty("total").GetInt32().Should().Be(EntryCount);
        body.GetProperty("sort").GetString().Should().Be("sequence:desc");
    }

    [Fact]
    public async Task Get_SortAscWithFullLimit_ReturnsWholeLogOldestFirst()
    {
        var response = await _factory.CreateClient().GetAsync($"/api/rooms/{RoomCode}/activity?sort=sequence:asc&limit=500");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Sequences(body).Should().Equal(Enumerable.Range(1, EntryCount));
        body.GetProperty("sort").GetString().Should().Be("sequence:asc");
    }

    [Fact]
    public async Task Get_DescWithOffset_ReturnsOlderPage()
    {
        var response = await _factory.CreateClient().GetAsync($"/api/rooms/{RoomCode}/activity?sort=sequence:desc&limit=50&offset=50");

        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Sequences(body).Should().Equal(Enumerable.Range(1, 35).Reverse());
    }

    [Fact]
    public async Task Get_WithInvalidSort_Returns400()
    {
        var response = await _factory.CreateClient().GetAsync($"/api/rooms/{RoomCode}/activity?sort=bogus");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("success").GetBoolean().Should().BeFalse();
        body.GetProperty("error").GetString().Should().Contain("sequence:asc").And.NotContain("Parameter");
    }

    [Fact]
    public async Task Get_UnknownRoom_Returns404()
    {
        var response = await _factory.CreateClient().GetAsync("/api/rooms/NOPE99/activity");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
