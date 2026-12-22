namespace ChipTracker.Presentation.Endpoints;

public class CreateRoomRequest
{
    public required int StartingStack { get; set; }
    public required int SmallBlind { get; set; }
    public required int BigBlind { get; set; }
    public ChipTracker.Domain.Enums.BettingStructure BettingStructure { get; set; } = ChipTracker.Domain.Enums.BettingStructure.NoLimit;
}

public class JoinRoomRequest
{
    public required string Name { get; set; }
}

public class StartGameRequest
{
    public required string PlayerId { get; set; }
}
