# Dustwake

A free-for-all FPS at Relay Station 07. Every player opens the same `Dustwake.html`. A recent desktop Chrome or Edge with WebAssembly, WebGL 2 and hardware acceleration is recommended. Extract the HTML from its ZIP before opening. No installer, local server or account is required to play.

## Play with friends

1. Choose your callsign at the top left. One player selects **Host match** and waits for **Room online**.
2. Share the six-character code privately. Each friend opens their own copy of the game, selects **Join match** and enters that code.
3. Choose a kill target and optional bots. The room fits six players including the host and bots. Friends joining the lobby take priority over bots.
4. When everyone appears in the lobby, the host selects **Start match**. Guests select **Deploy** to capture their mouse.
5. Keep the hosting tab in the foreground. The match continues when an online player opens the pause menu. New players can join between rounds. The host can return everyone to the lobby for another match.

**If the code service is unavailable**, the host can choose **Direct invite** in the lobby. Send the long invite to one friend. The friend chooses **Join match → Direct invite**, pastes the invite, chooses **Create reply** and sends the entire reply back. Paste that reply into the host window and choose **Connect**. Use one new invite per friend.

**Privacy and connectivity.** Share codes and invites only with people you trust. The host is authoritative and can modify the game. There is no account verification, dedicated server or anti-cheat service. Network peers can learn each other's IP addresses. Short codes use PeerJS Cloud for signalling, with PeerJS's default ICE configuration. Direct invites exchange WebRTC descriptions manually and use public STUN servers for address discovery. The game uses data channels only and never needs your camera or microphone. Some routers, firewalls, VPNs and managed browsers block peer connections. Try the same Wi-Fi or use split screen. Closing the host ends the room.

**Offline.** Choose **Practice** for one to five bots on three difficulty levels. Choose **Split screen** for two players on one display with up to four bots. Player one uses the mouse and keyboard. Player two can use a standard gamepad or the second keyboard layout. On some keyboards, holding many keys at once may drop inputs. No external requests are needed for these modes.

## Controls

| Action | Player 1 | Player 2 on shared keyboard | Standard gamepad |
| --- | --- | --- | --- |
| Move | WASD | IJKL | Left stick |
| Look | Mouse | Arrows | Right stick |
| Aim | Hold right mouse or E | Period | LT |
| Fire | Left mouse or F | Enter or / | RT |
| Jump | Space | U | A |
| Sprint | Left Shift | Y | Left stick click |
| Reload | R | O | X |
| Switch | 1 / 2, Q or mouse wheel | H | Y |
| Pause or match menu | Esc or P | Esc or P | Start |
| Scores | Hold Tab | Hold Tab | Use keyboard |
| Mute | M | M | Use keyboard |

In single-player view, the arrows also turn and aim. Click the arena to recapture the mouse. When mouse capture is unavailable, drag to turn. Touchscreens have a virtual stick, swipe aiming and action buttons. The on-screen **Controls** guide shows the touch layout. The game can remember settings and callsign locally when browser storage is available.

## Win a round

Reach 5, 10 or 20 eliminations, or lead after five minutes. Fewer deaths break ties, then the game calls a draw. The top bar compares your score in teal with the best opposing score in orange. The map shows solid cover, available medkits, visible opponents and recent shots.

* The **VX-7 Carbine** holds 26 rounds. It deals 24 damage, or 40 on a headshot. Hold fire for continuous shots.
* The **Lance Rail** holds five rounds. It deals 71 damage, or 118 on a headshot. Hold aim to zoom.
* A fresh life has 100 HP. A kill restores 20 HP. Green crosses restore 45 and return after ten seconds. Automatic regeneration starts after four seconds without damage.
* Blue pads launch you onto high ground. After a death, return in 2.3 seconds with 1.6 seconds of protection. Firing ends protection early.

The upper-right FPS meter counts completed animation-frame callbacks in the foreground. It measures rendering cadence, independently of the 60 Hz simulation. Guests also see round-trip latency. **Settings** lets you adjust sensitivity, view angle, audio, vertical inversion, camera movement, graphics quality and the counter. Adaptive quality changes internal resolution with measured frame rate. Performance mode uses baked lighting. Set it before opening a match to also disable multisample antialiasing.

## Where AXIOM runs

Choose **AXIOM** at the bottom right of the title screen to save the exact game listing. The HTML includes [dustwake.ax](../examples/dustwake.ax) as plain text, plus the [AXIOM packer](../tools/pack.asm) and [WebAssembly compiler](../compiler/wasm.asm) as embedded WebAssembly modules. Each page load packs the source into AXG1, compiles the graph, then instantiates the resulting game module. [Build instructions](build.md#build-dustwake) cover both Windows and Linux.

For a quick experiment, make a copy of the HTML, open it in a plain text editor, and find `const rifleSize 26` inside `<script type="text/x-axiom" id="rules">`. Change 26 to 19, save and open that copy in your browser. The starting magazine and ammo meter both change. Share the same edited file with your friends. A rules-version check rejects incompatible modules. Use the source checkout for map or host changes.

**AXIOM** controls spawns, movement, gravity, jumping, floor and wall collision, launch pads, medkits, health, reloads, hit testing, damage, timers and scoring. Arena collision boxes and item positions also come from this module. The weapon rays intersect the nearest solid or eligible player. Headshots use impact height.

**The browser host** normalizes input, makes bot decisions, draws a 3D world using Three.js, animates the weapons and characters, generates sound effects with Web Audio, and handles menus and networking. The WebAssembly engine runs the compiled AXIOM rules. There is no AI model or API key involved. The browser version does not imply an FPS advantage over another implementation.

## Simulation and network format

Dustwake uses the [tool profile](axg1.md#webassembly-host) for one deterministic transaction per tick. Each input and output contains 320 little-endian 32-bit integers, or 1,280 bytes. A different length produces error 51. The Windows build produces `build/dustwake.exe` for running a transaction with two file paths. To play, open the HTML.

| Word indices | Meaning |
| --- | --- |
| 0–4 | Tick, ticks left, kill target, winner (0 ongoing, 1–6 player, 7 draw), countdown |
| 5–9 | Solid count and payload byte offsets for solids, spawns, medkits and pads |
| 10–15 | Two magazine sizes, reload durations and firing intervals |
| 16–19 | Medkit cooldowns in ticks |
| 20–31 | Reserved |
| 32–319 | Six 48-word player records, base `32 + 48 × id` |

| Relative words | Player fields |
| --- | --- |
| 0–6 | Kind (0 absent, 1 human, 2 bot), position XYZ in centimetres, velocity XYZ with vertical velocity in 1/64 cm per tick |
| 7–11 | HP, protection, time until respawn, kills, deaths |
| 12–19 | Gun, two magazines, cooldown, reload, grounded, kill streak, last killer |
| 20–27 | Shot serial, impact XYZ, victim, result bits (1 head, 2 lethal), damage event count, pickup count |
| 28–31 | Intent, jumps, damage dealt by most recent shot, life serial |
| 32–38 | Yaw and pitch in 1/10,000 radians, movement XZ in 1/1,024 units, aim XYZ in 1/4,096 units |
| 39–45 | Buttons, requested weapon, input sequence, regeneration delay, pad flag, last attacker, last shot weapon |
| 46–47 | Reserved |

Guest inputs contain seven signed integers for sequence, yaw, pitch, side, forward, buttons and requested weapon. The host bounds inputs and derives movement and shot vectors. It sends a world snapshot every three ticks and at match end. The guest predicts its movement with a second copy of the AXIOM state and replays outstanding commands when snapshots arrive. Only the host awards damage and points. Browser tabs sharing an origin and profile can use BroadcastChannel as a local transport where supported.
