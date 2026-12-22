using ChipTracker.Domain.Engine;
using ChipTracker.Domain.Entities;
using ChipTracker.Domain.Enums;
using FluentAssertions;

namespace ChipTracker.Domain.Tests;

public class PotLimitTests
{
    private static List<Player> Players(params int[] stacks) =>
        stacks.Select((s, i) => new Player { PlayerId = $"p{i + 1}", Name = $"P{i + 1}", Stack = s }).ToList();

    /// <summary>3-handed, blinds 10/20, dealer p1: p2 SB, p3 BB, p1 first to act with pot 30.</summary>
    private static GameState ThreeHanded(BettingStructure structure, params int[] stacks) =>
        GameEngine.CreateInitialState(Players(stacks.Length == 0 ? [1000, 1000, 1000] : stacks), 10, 20, 0, structure);

    private static ActionRequest Act(string id, PokerAction a, int? amount = null) =>
        new() { PlayerId = id, Action = a, Amount = amount };

    private static GameState Apply(GameState s, string id, PokerAction a, int? amount = null)
    {
        var r = GameEngine.ValidateAction(s, Act(id, a, amount));
        r.IsSuccess.Should().BeTrue(r.Error);
        return r.Value!;
    }

    [Fact]
    public void Preflop_MaxRaiseTo_IsCallPlusPot()
    {
        var s = ThreeHanded(BettingStructure.PotLimit);
        var p1 = s.Players.First(p => p.PlayerId == "p1");

        GameEngine.GetMaxBetOrRaiseTo(s, p1).Should().Be(70); // call 20 -> pot 50 -> raise to 20 + 50
    }

    [Fact]
    public void Preflop_RaiseAtCap_Succeeds_AboveCap_Fails()
    {
        var s = ThreeHanded(BettingStructure.PotLimit);

        GameEngine.ValidateAction(s, Act("p1", PokerAction.Raise, 70)).IsSuccess.Should().BeTrue();

        var over = GameEngine.ValidateAction(s, Act("p1", PokerAction.Raise, 71));
        over.IsSuccess.Should().BeFalse();
        over.Error.Should().Contain("70").And.Contain("pot limit");
    }

    [Fact]
    public void NoLimit_SameRaise_IsAllowed()
    {
        var s = ThreeHanded(BettingStructure.NoLimit);

        GameEngine.ValidateAction(s, Act("p1", PokerAction.Raise, 500)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Reraise_UsesPotIncludingOutstandingBet()
    {
        var s = ThreeHanded(BettingStructure.PotLimit);
        s = Apply(s, "p1", PokerAction.Raise, 70); // pot 100
        var p2 = s.Players.First(p => p.PlayerId == "p2"); // SB, has 10 in

        // call 60 -> pot 160 -> raise to 70 + 160 = 230
        GameEngine.GetMaxBetOrRaiseTo(s, p2).Should().Be(230);
        GameEngine.ValidateAction(s, Act("p2", PokerAction.Raise, 231)).IsSuccess.Should().BeFalse();
        GameEngine.ValidateAction(s, Act("p2", PokerAction.Raise, 230)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Postflop_MaxBet_IsPot()
    {
        var s = GameEngine.CreateInitialState(Players(1000, 1000), 10, 20, 0, BettingStructure.PotLimit);
        s = Apply(s, "p1", PokerAction.Call);
        s = Apply(s, "p2", PokerAction.Check);
        s.Phase.Should().Be(GamePhase.Flop);
        s.Pot.Should().Be(40);

        GameEngine.ValidateAction(s, Act("p2", PokerAction.Bet, 41)).IsSuccess.Should().BeFalse();
        GameEngine.ValidateAction(s, Act("p2", PokerAction.Bet, 40)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void AllIn_OverCap_Rejected_UnderCap_Allowed()
    {
        var big = ThreeHanded(BettingStructure.PotLimit);
        var rejected = GameEngine.ValidateAction(big, Act("p1", PokerAction.AllIn));
        rejected.IsSuccess.Should().BeFalse();

        var small = ThreeHanded(BettingStructure.PotLimit, 60, 1000, 1000); // 60 <= cap of 70
        GameEngine.ValidateAction(small, Act("p1", PokerAction.AllIn)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void AllIn_ThatIsOnlyAShortCall_IsAllowed()
    {
        var s = ThreeHanded(BettingStructure.PotLimit, 15, 1000, 1000);

        GameEngine.ValidateAction(s, Act("p1", PokerAction.AllIn)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void NoLimit_AllIn_Allowed()
    {
        var s = ThreeHanded(BettingStructure.NoLimit);

        GameEngine.ValidateAction(s, Act("p1", PokerAction.AllIn)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void MaxBetOrRaiseTo_NeverBelowMinimumLegal()
    {
        var s = GameEngine.CreateInitialState(Players(1000, 1000), 10, 20, 0, BettingStructure.PotLimit);
        s.Pot = 5; // artificially tiny pot
        s.CurrentBet = 0;
        var p = s.Players[0];
        p.CurrentBet = 0;

        GameEngine.GetMaxBetOrRaiseTo(s, p).Should().Be(20);
    }

    [Fact]
    public void Clone_PreservesBettingStructure()
    {
        var s = ThreeHanded(BettingStructure.PotLimit);

        s.Clone().BettingStructure.Should().Be(BettingStructure.PotLimit);
    }

    [Fact]
    public void DefaultStructure_IsNoLimit()
    {
        GameEngine.CreateInitialState(Players(1000, 1000), 10, 20, 0).BettingStructure.Should().Be(BettingStructure.NoLimit);
    }
}
