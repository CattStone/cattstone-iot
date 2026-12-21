# Hub

The hub stores the household's rules and serves the dashboard. It is the only route between a person's devices and the hardware (FR-5).

This page describes the full design. [The prototype](#the-prototype) covers what exists today.

## Hardware

| ID | Requirement |
| --- | --- |
| HWI-1 | The hub must be a compact, low-power computer. It should run fanless from a standard 5 V USB supply. The design targets Raspberry Pi-class hardware. |
| | It must keep working with no internet connection and resume on its own after a power cut. |
| | It must provide a button that starts pairing and a status light for states such as ready and pairing. |
| HWI-5 | The hub should support an optional battery and report when it is running on one. Shutdown on battery must be orderly so that storage is not corrupted. |

The software is written in C++ and targets a lightweight Linux system.

## Responsibilities

- Pair with buds and track whether each is connected.
- Receive readings and mark stale or missing ones as unknown.
- Decide Settings and keep alerts.
- Run the rules that act at a moment.
- Send each bud the rules for its own outputs.
- Check rules as they are saved, and keep running the last rules that passed.
- Store the rule document and the history of readings.
- Serve the dashboard and its API.
- Log faults and who changed what.

## Modules

| Module | Role |
| --- | --- |
| Dashboard API | Authenticates requests and pushes live updates |
| Bud manager | Pairs buds and exchanges messages with them |
| Automation engine | Evaluates rules and applies Safeguards to every command |
| Storage | Saves the rule document and the history of readings |

The radio transport is kept apart from the automation engine, so a change of wireless technology would stay inside the bud manager.

## Stored rules

The hub stores the household's automations as one JSON document in the [rule format](https://github.com/CattStone/cattstone-iot/blob/main/shared/rule_format.md). The dashboard builds each automation, and the hub checks it before storing it. Live values are computed at each step and not stored.

```json
{
  "id": "water-fern",
  "name": "Water fern",
  "rules": [
    {
      "id": "r2",
      "kind": "never",
      "part": "plant-pump",
      "value": "on",
      "while": {"reading": "tank", "below": 15}
    }
  ]
}
```

The dashboard shows that rule as a sentence.

> While *Tank* level is below 15%, never let *Plant pump* run.

The format stores values and no wording. The words come from each part's phrasebook.

### Entities

| Entity | Key | Also holds |
| --- | --- | --- |
| Bud | id | Its sockets |
| Part | id, such as `plant-pump` | Its bud and socket, plus its type |
| Member | part and name | Its kind. A reading has a unit and a staleness bound. A control has a usual value and a time limit for a person's command. |
| Automation | id, such as `water-fern` | Its name, and its rules in the order the dashboard shows them |
| Rule | automation and id, as in `water-fern/r2` | Its kind, plus the condition or trigger it acts on |
| Control | a member or a Setting | Its usual value and its list of rules, highest first |
| Situation | id | A condition |
| Setting | id | A range or named values, plus a usual value |
| Alert | id | Its text. The hub keeps its state. |

Members come from the part's type, which ships with the hub. Buds and parts are what the hub learns as buds pair. Automations and their rules live in the rule document.

### Not in the format yet

- Conditions that combine others. Each condition compares one reading with a number.
- `When` triggers other than a repeating interval and a time of day, such as a button press or a condition.
- Tests for an unknown reading.
- Lists, Situations and Settings.

### Constraints

- An automation's id is unique within the household, and a rule's id is unique within its automation. Neither changes when the automation is renamed or the rule is edited. People see names, which they can change freely.
- A socket holds one part.
- A value must fit its member. A number stays within the member's range, and a named value is one the phrasebook lists.
- Saving an unchanged automation changes nothing.

The editor keeps a small store of its own for drafts and routines. Deleting all of it leaves every rule running as before.

## Design decisions

- **State in memory.** Current readings and rule states stay in memory. Only the rules affected by a changed reading or an expired timer are evaluated again.
- **Desired and reported values.** The hub tracks the value it asked an output to take apart from the value the bud reports. It retries an unconfirmed change within limits and records a fault if no confirmation arrives.
- **Restart.** Saved rules and their memory are restored. Readings start as unknown until heard again. A timed run that was interrupted does not restart.
- **Storage wear.** Writes are grouped, since flash storage wears out. Old readings and logs are purged automatically, and the user is warned when storage runs low. Security events are exempt from purging.
- **Faults.** A fault inside the hub restarts it from saved state while the buds keep running, and a notice says so.

## API

The dashboard talks to the hub over HTTP with JSON and receives live updates over a WebSocket. Every request that reads private data or changes anything requires a signed-in session. Anyone can build their own dashboard against the same API.

The API and the bud message format are versioned so that an update does not break an existing setup. The [OpenAPI draft](https://github.com/CattStone/cattstone-iot/blob/main/docs/api/mitty-hub-openapi.yaml) lists the proposed endpoints.

## The prototype

The prototype in [`hub/`](https://github.com/CattStone/cattstone-iot/tree/main/hub) is a C++17 program with no third-party libraries. It runs one watering setup against a simulated bud or a real one over Bluetooth, and serves the part of the API listed in its [API notes](https://github.com/CattStone/cattstone-iot/blob/main/hub/docs/api-notes.md). It stores and checks automations but does not run them yet. It can also serve the dashboard's built files. Its [README](https://github.com/CattStone/cattstone-iot/tree/main/hub#readme) covers building and running it.

The simulated bud can be told to go offline, or to delay or drop an output request, which exercises the handling of desired and reported values.

### Not built yet

- Choosing a bud and a pairing window. The prototype connects to the bud address it is given.
- Running stored automations. The watering rule that runs is fixed in code.
- Live updates over a WebSocket.
- Saving history. A restart loses it, and automations are kept only with `--data-dir`.
- Accounts and encrypted connections. [Security](Security#signing-in) describes the stand-in.
