using System.Text.Json.Serialization;

namespace ChipTracker.Domain.Enums;

/// <summary>Betting limits for a room. NoLimit must stay 0 so legacy persisted rooms default to it.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum BettingStructure
{
    NoLimit = 0,
    PotLimit = 1
}
