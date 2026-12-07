# Deal Me In

Deal Me In replaces the chip set at your poker night. Bring a deck of cards and 2–9 players, each with a phone. You deal the cards and decide who won; the app keeps everyone's chip stacks, bets, and pots in sync. No account or app install is required.

**[Create a table](https://deal-me-in.com/)** · **[Join with a room code](https://deal-me-in.com/join)**

![A nine-player table before the flop: the blinds are posted, the pot is 30, and Alice is waiting for her turn.](planning/ui-overhaul-retro-cartoon/reference/10-landscape.png)

## Play your first hand

1. **Set the stakes.** Pick a preset or enter your own starting stack and blinds, then select **Create Game**. Join the lobby with your name first to take the host seat.
2. **Seat your friends.** Players scan the lobby QR code, open your invite link, or enter the room code. Arrange the seats clockwise to match the real table, then select **Start Game**. The first player in the seating order deals first.
3. **Deal real cards and bet on your phones.** The app posts the blinds and shows whose turn it is and how much it costs to call. As players check, bet, raise, call, or fold, everyone sees the updated pot.
4. **Award the chips.** If everyone but one player folds, the app awards the pot automatically. At showdown, compare your cards and select the winner or split the pot. When an all-in creates side pots, the app shows who is eligible for each one.

Between hands, check the standings, look back through the activity log, or rebuy if you've run out of chips.

## Run locally

With Git and Docker Compose installed and Docker running:

```sh
git clone https://github.com/t-j-c/chip-tracker.git
cd chip-tracker
docker compose up --build -d
```

Open [localhost:3000](http://localhost:3000). To play across phones on the same Wi-Fi, open the host computer's LAN address on port `3000` **before creating the table** so the QR code points to an address the other phones can reach.

Compose runs the web app, API, and DynamoDB Local without an AWS account. Run `docker compose down` to stop them. The local database is in memory, so stopping it clears your rooms.

## Development and documentation

The [React and TypeScript frontend](src/frontend/) sends player actions to the [ASP.NET Core backend](src/backend/) over HTTP. The backend applies the poker rules, saves room state in DynamoDB, and sends updates to the table over WebSockets.

### Production architecture

Route 53 points `deal-me-in.com` at CloudFront. Each browser uses that one address to load the app, submit a move, and receive updates when someone else acts.

```mermaid
flowchart TD
    accTitle: Deal Me In production architecture
    accDescr: CloudFront serves the React app from S3. Moves go through the HTTP API to the game Lambda, which saves room state and pushes updates to registered WebSocket connections.
    players["Players' browsers"] <-->|HTTPS and WSS| edge["CloudFront"]
    edge -->|App files| site["Private S3 bucket · React app"]
    edge -->|/api/*| http["API Gateway · HTTP API"]
    edge <-->|/ws| ws["API Gateway · WebSocket API"]

    http --> game["API Lambda · ASP.NET Core"]
    ws -->|On connect| connect["WsConnect Lambda"]
    game -->|Read and save state| rooms[("DynamoDB · Rooms")]
    connect -->|Check room exists| rooms
    connect -->|Register connection| connections[("DynamoDB · Connections")]
    game -->|Look up room connections| connections
    game -.->|Push room snapshot| ws
```

### Further reading

| If you're working on… | Start here |
| --- | --- |
| Table layout and controls | [UI design system](planning/ui-overhaul-retro-cartoon/01-design-system.md) and [reference screens](planning/ui-overhaul-retro-cartoon/reference/) |
| Keeping players in sync | [Real-time design plan](planning/MVP/realtime-rewrite-plan.md) for the reasoning behind HTTP commands, WebSocket updates, and reconnects |
| A code change | [CI workflow](.github/workflows/ci.yml) for build, lint, and test commands; [end-to-end scenarios](tests/e2e/tests/) for player-facing behavior |
| Hosting your own deployment | [Infrastructure guide](infra/README.md) for the AWS architecture, CDK setup, deployment, and rollback |