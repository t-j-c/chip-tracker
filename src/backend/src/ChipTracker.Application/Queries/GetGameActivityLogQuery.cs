using ChipTracker.Application.DTOs;
using ChipTracker.Application.Interfaces;
using ChipTracker.Domain.Entities;
using MediatR;

namespace ChipTracker.Application.Queries;

/// <summary>
/// Query to fetch activity log for a specific game room.
/// Supports sorting and pagination. <paramref name="Sort"/> is "&lt;field&gt;:&lt;asc|desc&gt;"
/// (only "sequence" is sortable); it defaults to newest-first. <paramref name="Offset"/> is
/// applied after sorting, so with the default sort offset 0 is the newest page.
/// </summary>
public record GetGameActivityLogQuery(
    string RoomCode,
    int? Limit = 50,
    int? Offset = 0,
    string? Sort = null
) : IRequest<GetGameActivityLogResponse>;

/// <summary>Thrown when the requested sort is not "&lt;field&gt;:&lt;asc|desc&gt;" for a sortable field.</summary>
public class InvalidActivitySortException : ArgumentException
{
    public InvalidActivitySortException(string message) : base(message) { }
}

public record GetGameActivityLogResponse(
    List<ActivityEntryDto> Entries,
    int Total,
    int Limit,
    int Offset,
    string Sort = GetGameActivityLogQueryHandler.DefaultSort
);

/// <summary>
/// Handler for GetGameActivityLogQuery.
/// Fetches activity log from room and maps to DTOs.
/// </summary>
public class GetGameActivityLogQueryHandler : IRequestHandler<GetGameActivityLogQuery, GetGameActivityLogResponse>
{
    public const string DefaultSort = "sequence:desc";
    public const int DefaultLimit = 50;

    private readonly IRoomRepository _roomRepository;

    public GetGameActivityLogQueryHandler(IRoomRepository roomRepository)
    {
        _roomRepository = roomRepository;
    }

    public async Task<GetGameActivityLogResponse> Handle(GetGameActivityLogQuery request, CancellationToken cancellationToken)
    {
        var room = await _roomRepository.GetByRoomCodeAsync(request.RoomCode, cancellationToken);
        
        if (room == null)
            throw new InvalidOperationException($"Game room {request.RoomCode} not found");

        var descending = ParseSort(request.Sort);
        var limit = Math.Clamp(request.Limit ?? DefaultLimit, 1, GameRoom.MaxActivityLogEntries);
        var offset = Math.Max(request.Offset ?? 0, 0);

        var total = room.ActivityLog.Count;
        var ordered = descending
            ? room.ActivityLog.OrderByDescending(e => e.Sequence)
            : room.ActivityLog.OrderBy(e => e.Sequence);
        var entries = ordered
            .Skip(offset)
            .Take(limit)
            .Select(ActivityEntryDto.MapFromDomain)
            .ToList();

        return new GetGameActivityLogResponse(entries, total, limit, offset, descending ? "sequence:desc" : "sequence:asc");
    }

    /// <summary>
    /// Parses "&lt;field&gt;:&lt;asc|desc&gt;" (case-insensitive) and returns whether the order is descending.
    /// Null/blank means the default (newest first). Throws <see cref="InvalidActivitySortException"/> if invalid.
    /// </summary>
    private static bool ParseSort(string? sort)
    {
        if (string.IsNullOrWhiteSpace(sort))
            sort = DefaultSort;

        var parts = sort.Split(':');
        if (parts.Length == 2)
        {
            var field = parts[0].Trim().ToLowerInvariant();
            var direction = parts[1].Trim().ToLowerInvariant();

            // Whitelist of sortable fields; add a switch arm here to support more.
            if (field == "sequence" && direction is "asc" or "desc")
                return direction == "desc";
        }

        throw new InvalidActivitySortException(
            $"Invalid sort '{sort}'. Expected 'sequence:asc' or 'sequence:desc'.");
    }
}
