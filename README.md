# Armies of Heresy

[**Open the army builder in your browser**](https://jffrsntaylor.github.io/Armies-of-Heresy/)

Build an army, equip its units and look up rules on one screen. Armies of Heresy is an unofficial offline roster builder for **The Horus Heresy (2nd Edition)**, **Warhammer 40,000 (5th Edition)** and **Warhammer: The Old World**.

![Space Marines example showing the unit catalogue, army roster and Tactical Squad reference sheet](assets/roster-preview.png)

Choose a faction, mix in allies, track points and export a printable list. Your rosters stay in your browser. The local desktop version also supports separate private PDF libraries for all three games.

## Play offline on a tablet or laptop

1. Open the [hosted app](https://jffrsntaylor.github.io/Armies-of-Heresy/) once while connected. Start building immediately. There is no setup or account.
2. Select the cloud icon in the header to check progress. Wait for **Ready offline** before disconnecting. Bookmark the page and reopen it in the same browser. If a connection drops, reconnect and choose **Retry offline setup**.
3. For a home screen shortcut on iPad, open the site in Safari and use **Share → Add to Home Screen**. In Chrome or Edge, use the browser's install option if available. Open the shortcut online once and check for **Ready offline** in that window.

The app stores its files and community references on this device. Private browsing, clearing site data or low storage can remove them. Use **Export → Save roster JSON** and **My rosters → Import roster JSON** to back up lists or move them between the website, a shortcut and a local copy. These can have separate storage. Builder rosters stay local. Sharing a campaign is optional.

## Optional local desktop setup

On Windows, double-click **Start.cmd**. On a new checkout this uses Python 3.10 or newer and an internet connection to prepare the catalogues. Once built, open **index.html** directly in Chrome or Edge, even offline. All fonts and illustrations are local.

For manual setup, run `python prepare.py` from this folder, then open `index.html`. On macOS or Linux use `python3`. The catalogue importer uses the Python standard library. It caches the original files under `.cache/` and generates `data/hh.js`, `data/fifth.js` and `data/tow.js`. To rebuild one system use `python prepare.py --game fifth`, substituting `hh` or `tow` as needed. To use your own compatible catalogue folder, add `--source "path/to/folder"` with the matching game. Keep all of its system and library files together.

## Build a list

1. Pick a system in the header. The first visit opens an editable example for each game. **New roster** starts an empty list. Choose an allegiance, army and points limit. Select the roster name to revise them.
2. In **Unit catalogue**, search or filter by role. Type at least three characters to include nested options. **Creed** shows the Company Command Squad, **Chenkov** shows the Infantry Platoon and **Pask** shows the Leman Russ Squadron. The **+** button adds the unit with its starting equipment and highlights the matching choice or its nearest available parent. Select optional upgrades yourself.
3. Expand a unit in **Army roster**. Expand its model or sergeant to see the choices underneath. Each numbered row has its own equipment. When a model has only a quantity counter, the choices apply to every copy. Use **Custom item** for a named adjustment, including a negative correction. The unit menu duplicates or removes that unit.
4. **Add allies** adds a second army. The two catalogue tabs choose which army receives the next unit. Both armies spend the same budget. Replacing a detachment removes its units after confirmation. Undo and redo work during the active editing session.
5. The parchment shows the selected profile. Use **Wargear** or **Equipment** to jump to the loadout. Expand a rule or item with **+**. Tap a dotted underline to read a definition. **Back** retraces linked rules and **×** or Escape returns to the same spot on the sheet. Press **/** to search across the active game.
6. **My rosters** lists saved armies and imports roster JSON. **Export** saves editable JSON, plain text, or a printable list. Browser storage is specific to this browser profile and location. Export JSON backups before moving the folder, changing browsers or clearing browser data.

When you open an older roster, eligible models inherit their original shared equipment. You can then equip them individually, including Guard gunners, Heresy Predators and Dwarf Gyrocopters. Large groups and unit-wide upgrades still use shared choices. Use the updated builder on both devices when moving lists with individual loadouts.

## Check an army

**Army checks** covers all 98 army lists. Choose a role to find choices in that detachment, or a warning to review the unit, squad or points limit. The checks leave narrative play open.

* **40K fifth edition** counts the primary force, including selected character unlocks, retinues, unique characters and special slot limits. Guard platoons occupy one Troops slot.
* **Horus Heresy second edition** separates primary and allied choices. Checks cover compulsory slots, Warlords, support units and the combined Primarch and Lords of War budget where applicable. Households and Titan Maniples have separate charts.
* **The Old World** shows Open War allocations in points. Each bar marks the minimum or maximum share of the game limit. Checks include variant lists, Generals, battle standards, selected item restrictions and allied contingents.

## Print a personalised codex

Open a roster with at least one unit and choose **Export → Personalised codex**. This works with every army in all three games, including allies. On a phone, tap **Customise** to open the settings.

1. Set the title, commander, motto and introduction. Under **Unit inscriptions**, choose a squad, vehicle or regiment to add a display name and notes. These names appear only in the codex. The app saves the settings with your roster and includes them in roster JSON. Check your notes before sharing a file.
2. Choose A4 or US Letter. **Low ink** removes illustrations and shaded backgrounds. You can start each unit on its own page or add a blank battle record for scores, casualties and notes.
3. Select a unit in the contents to jump to its profiles. The small numbers beside equipment, weapon types and rules point to pages in this codex. Choose the running title to return to the contents. Turn off **Include linked definitions** for a shorter appendix, or turn off the appendix for just the roster and cards.
4. Choose **Print or save PDF**. Match the paper size in the print dialog, disable browser headers and footers and select a printer or **Save as PDF**. **Export → Print simple roster** is still available.

The cards use the selected loadouts and points from the builder. A Guard platoon can fill several cards, with the command squad, individual squads, Conscripts and transports showing their own equipment. Officer orders depend on the officers in the roster. Profile quantities can include mounts and command upgrades. A spell list describes the spells available to a caster.

The appendix uses catalogue descriptions and labelled play summaries. It leaves private scans and OCR out of the document. Wait for **Ready offline** to finish loading community descriptions on the web. Missing definitions are flagged. Entries such as army options and off-table strikes can lack a model profile. The preview uses existing illustrations for the game and broad unit types.

## Campaign mode

![Imperial Guard transports above Vesper with an enemy fleet blocking the landing](assets/campaign-preview.png)

Open **Campaign** beside the game tabs. Choose [40K fifth edition](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=fifth), [Horus Heresy](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=hh) or [The Old World](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=tow). Campaigns use original house rules for 2–4 players. Tabletop battles use the game you selected. All players in a campaign use the same edition.

On all three maps, tap a **unit token** for its strength, orders of battle and equipment. The colour identifies its commander. A numbered stack opens a list of the units there. Zoom in to spread out tokens or use the same badges under **Orders**. The map shows living units in garrisons and with active fleets or warbands. Reserves, units in transit and forces hidden by fog stay off the map.

**Deploy on the map.** Open **Deploy**, choose a player, then drag a token or a name from the list to a highlighted location. Use the warband or fleet name to place the whole group. In a shared lobby, use your own deployment zone and select **Ready** when you’re done.

**Give orders.** Drag your token to a connected location or tap it, choose **Move on map** and pick a destination. Drag a stack to choose which unit gives the order. Review who moves and how many action points (AP) you’ll have left, then confirm or cancel. Drop troops at their current location to deploy, join a group or transfer to another friendly group. Joining a group and moving with it costs 1 AP plus travel. Fleets carry all embarked troops when they move.

**Next move** in Orders suggests an action for the selected location. Choose **How to play** there for the objective and a short turn guide.

The setup screen lets you choose a game, start a campaign, paste an invitation or import a campaign file. **Your campaigns** shows all three editions saved in this browser. Choose **Resume** for a local game or **Rejoin** for a shared room. Use **Continue setup** to recover an unfinished setup in this tab.

### The Old World

[Play The Siege of Greyford](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=tow&scenario=greyford) to lead Bretonnia against the Warriors of Chaos. The Gilded Lances hold the field outside Greyford. Bombard the settlement, deploy the bearer of the Banner of the White Hart and fight for the smithy. Protect the supply road from Highmarch before the Ashen Host returns.

![The Shattered Realms with Greyford contested by Bretonnia and the Warriors of Chaos](assets/realm-preview.jpg)

Choose **New campaign → Realm** to set your season, map seed, roads, points and victory conditions. Under **Provinces**, name and place 3–12 settlements, choose terrain and assign landmarks. **Forces** sets each army’s home and starting provinces. **Deploy** assigns regiments to a marching warband, a garrison or the campaign reserve. The host can form a **New warband** during setup before inviting players.

**Split a warband.** Drag a regiment to a neighbouring province and choose **Split & march**, or use **Split warband** to stay where you are. Choose whole regiments, leave at least one living regiment behind and optionally name the new warband. Splitting costs 1 AP plus any march cost. Each commander can field up to eight warbands. The original needs at least two cohesion. Both groups share the original attack and armour ratings and divide current and maximum cohesion equally, with odd points staying in the original. Splitting preserves spent actions.

**Reunite troops.** With the field secure, transfer regiments between two friendly warbands in the province or merge the warbands for 1 AP. Merging requires matching attack and armour, and a combined maximum of 30 cohesion or less. Resolve any bombardment or incoming supply train tied to the departing warband first.

* **Conquest** awards VP for provinces you hold free of enemy forces at round end.
* **Capital defence** gives invaders until the last round to seize the capital with surviving regiments and drive its defenders from the settlement and field.
* **Camp raids** awards 2 VP for a successful attack and 1 VP for repelling it. Raid the command tent to force a retreat, burn the supply wagons to break cohesion or scatter the horses to send the defending regiments home. Each raid has its own tabletop layout and three objectives in Battle Mode.

#### Seasons and terrain

These are campaign house rules. In **Realm**, choose a starting season and let it change every 1, 2 or 3 full rounds, or keep it fixed. New campaigns start in summer and change season every round. Older campaigns keep their season fixed. Tap the season beside the province picker for the forecast and rules.

A march crosses one road. **March** shows the price on the map before you move. The destination determines the cost, and a slow road costs 2 AP instead of 1. In campaigns with only 1 AP per turn, all roads cost 1 AP.

| Season | Slow roads | Field battles |
| --- | --- | --- |
| Spring | Into riverlands or marshes | Usual terrain bonuses |
| Summer | None | Usual terrain bonuses |
| Autumn | Into marshes | Flank gets an extra +1 |
| Winter | Every road | Usual terrain bonuses |

* **Snow pass** and **Mountain hold** give the province owner +1 on field battle rolls and +2 VP in settlement battles. A **Walled city** gives its owner +1 settlement VP.
* **Heath** adds +1 to Charge, **Riverlands** adds +1 to Shield wall and **Badlands** adds +1 to Flank. Either side can use these bonuses. They add to season, defence and support bonuses. Camp raids keep their own scoring.
* **Woodland** lets a warband with an attached regiment and control of the field **Lay ambush** for 1 AP. The first enemy to march in loses 1 cohesion and flees home if it breaks. Only one ambush can wait in a province. It ends when triggered, when the warband leaves or loses its last regiment, or when its commander next takes a turn.
* With **Fog of war**, only the setter can see a waiting ambush. Send scouts before marching in. A successful scouting report clears the ambush. Captured scouts leave it in place.

#### Warbands and settlements

Defeat rival warbands in a **Field battle** to open the way into the settlement. Charge beats Shield wall, Shield wall beats Flank and Flank beats Charge. A broken warband returns home to rally. **Deploy troops** captures an undefended settlement. Against a garrison, use **Fight** for a settlement battle. Holding the field grants support and allows a siege bombardment.

Muster halls add RP, smithies reduce costs, keeps protect settlements and watchtowers aid field battles. A holy standard grants +1 Leadership on morale checks when its bearer takes part.

#### Supply roads, attrition and raids

With **Carry losses between battles** on, cut-off regiments in settlements and warbands lose **1 model at the end of their commander's turn, or 2 in winter**. The final model survives. The current season applies before the round changes. Home, reserves, routed warbands and troops in transit are safe. The end-turn confirmation shows exactly who will lose models. This rule also works with campaign operations off.

Keep a chain of friendly provinces free of enemy warbands and garrisons all the way home, including both ends. If a road is blocked, clear it, open a different route or pull back before ending the turn. Once reconnected, restore losses under **Reinforcements**.

With **Campaign operations** enabled, a supply train follows the shortest open road shown at dispatch. If the road closes, the train waits. Reopen it or recall the train and dispatch it on a new route. Older trains without a recorded road can use any clear path and can be raided only at the destination.

* Bring a warband with an attached regiment to any province on an enemy train's route. Use **Raid supply train** for 1 AP. Each warband can try once per turn. The train due first is the target.
* A raid succeeds on **4+** on a D6, or **5+** if an opposing warband is there. A successful raid destroys the wagons. The sender loses the RP and can dispatch the regiment again. A failed raid leaves the train intact.
* Under fog of war, direct sight reveals only the number of enemy trains passing through that province. Scouts cannot track trains. Only the raider and the train owner receive the roll. Cargo and route details stay with the owner.

With **Fog of war** on, select a neighbouring province and **Send scouts** for 1 AP. A single automatic D6 roll of 5+ lets enemy patrols intercept your riders. Previous sightings keep their original dates. Successful reports are private.

Existing Old World campaigns keep their rosters, positions, custom names and journal history. Older names and past orders can still use the original wording. The next sections use the equivalent space campaign terms for the other two editions.

### 40K and Horus Heresy campaigns

Choose **New campaign → System → Campaign mode**. Changing mode resets starting positions and control.

* **Planetary conquest** awards victory points for held, unblocked worlds at the end of each round. Older saves use this mode.
* **System defence** lets you name the defender and choose a capital. At round end an invader wins by holding the capital with troops on the ground and no opposing troops or active ships there. Otherwise the defender wins when time runs out.
* **Boarding actions** starts the fleets together with troops aboard. Win a raid for 2 VP or repel one for 1 VP. A draw earns neither side points.

In Boarding actions or System defence, bring two opposing fleets with troops aboard into the same orbit. Choose **Board**, select a boarding party and pick the **Bridge** to force retreat and 1 hull damage, **Engines** for 2 hull damage or **Hangar** to evacuate surviving defenders to their home world. A repelled attack costs the attacking ship 1 hull. Each fleet can attempt one boarding attack per turn. Play in Battle Mode or enter a tabletop result. Each deck offers an optional five-round mission with three objectives worth 1 VP each per round.

### Try The Vesper Run

Launch a separate two-player scenario in [fifth edition](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=fifth&scenario=vesper) or [Horus Heresy](https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html?campaign=hh&scenario=vesper). The same scenario is available under **Campaigns**. Select **Start The Vesper Run**, then **Invite** before giving orders to let a friend bring their own army. With fog off, the journal keeps the original scenario briefing if you change forces.

In fifth edition, *Resolute* controls orbit. Launch an **Orbital strike**, **Land troops** with the Conscripts carrying the Banner of the Ninth, and fight the garrison. Try **Morale check** in Battle Mode. If you take Vesper and keep the lane to Karsk clear, its forge cuts the price of sending Pask from 4 RP to 3. Use **Reinforcements** to send him to Vesper, then watch for *Nightfall* on the direct route from Morholt. An enemy fleet in orbit can hold up the convoy.

### Campaign operations

These optional house rules work across all three editions and campaign modes. New setups include them by default. Turn them off under **System** or **Realm** for classic play. In a previous save, the active commander can select **Orders → Enable campaign operations** for everyone. This preserves positions, damage, scores and remaining actions. Export a copy first if you want to keep both versions.

* **System** sets the starting balance, income and convoy travel time. The defaults give each commander 6 reinforcement points (RP), 2 more at the start of each subsequent turn, and a one-round journey. Unspent RP carry over. An existing campaign receives its first income in the round after activation.
* **Deploy → Location → Campaign reserve** holds a unit off the map. Under **Reinforcements** you can dispatch reserves and wiped units at full strength to a secure surface or a friendly ship stationed there. The journey takes 1–3 rounds. The route must be friendly and clear of hostile troops and fleets, including both endpoints. A blocked convoy or one whose ship has moved waits and retries each turn. Recall it for 1 AP to refund the original RP.
* **Units** lets you replace casualties immediately at home or on a secure route. Dispatches and replacements cost 1 AP plus 1 RP for every 50 points of missing strength, rounded up. Refitting a fleet costs 1 AP plus 1 RP per missing hull point. A supplied forge saves 1 RP on each order, with a minimum charge of 1 RP.
* **Worlds → Strategic site** assigns installations. Their benefits follow control and supply. The map shows working installations in green and crosses out inactive ones. Look for blue convoy chevrons, gold relic diamonds and red strike markers. The **Standings** ledger links each entry to its planet.

| Site | Benefit |
| --- | --- |
| Muster depot | +1 RP per later turn for each active depot |
| Forge works | Save 1 RP on each repair, replacement or convoy across your forces |
| Bastion | +2 ground VP defending this planet. The walls still function when enemies land if orbit and the rest of the route are clear |
| Defence relay | +1 to all friendly space battle rolls |
| Holy shrine | One portable named relic with an optional starting bearer |

**Orbital strikes** require sole control of orbit, an enemy on the ground and friendly troops on site or aboard a ship there. Each ship may fire once per turn. Spend 1 AP and 1 RP on a barrage. On a D6, a 1 misses, 2–3 adds 1 VP, 4–5 adds 2 VP and 6 adds 4 VP. A precision strike costs 1 AP and 2 RP and adds 2 VP plus the target's planetary defence. Only one strike can be pending at a world. The bonus applies to your next ground fight against that opponent this turn. Keep the firing ship there and maintain orbital control. The tabletop score is entered before bonuses.

**Holy relics** may start at a shrine or with a deployed unit. Spend 1 AP to recover a relic on a secure world or pass it to another unit on the same surface or ship. The bearer must participate in the battle. Allies receive +1 Leadership for morale checks, up to 10. Multiple relics, relays and forges each give their benefit only once. If the bearer is wiped, the relic drops at that battle's world. Either side may recover it. A ship with troops and sole orbital control can also recover a relic dropped away from its shrine.

In a ground or boarding battle, **Morale check** suggests a unit's Leadership. Enter two tabletop dice or roll 2D6 in the app. A total at or below the target passes. You can adjust Leadership for the situation. Opposing units use their deployment profiles because their casualties are recorded at settlement. Select **Wiped out** for the opposing relic bearer if necessary. The check is logged for the table to resolve. It leaves the original roster unchanged.

### Play your first turn in a custom campaign

1. Open fifth edition and choose **New campaign**. Under **Forces**, choose the Imperial Guard and Chaos Space Marines starters, then **Play locally**. In the default Relief scenario, the Guard fleet *Resolute* arrives above Vesper. Eight enemy units hold the surface. *Nightfall* blocks your landing.
2. Choose **Engage Nightfall**. Pick a tactic for each fleet and either enter two dice or let the app roll. On a shared phone, hide your first order before passing the device. To try a decisive win, use Intercept and a 6 against Broadside and a 1.
3. Once you hold orbit, **Land troops**. Choose which units go down. A platoon’s squads, its Conscripts and any dedicated transports can go to different places. Units left aboard travel with the fleet.
4. Select **Fight** to open Battle Mode or enter a tabletop result. A 3–4 score becomes 5–4 with the default orbital bonus. Finish the battle, record enemy survivors and apply the result. The victor holds Vesper if no other hostile ground troops remain.
5. Use **Units** to find the survivors, inspect damage, change a unit’s name or restore losses. Select **Move** on a fleet to plot its next jump. Tap a linked planet to preview the destination, or use the route list. **End turn** passes command. The final player’s turn triggers scoring.

### Design a campaign

* **System** sets 3–12 worlds, star colour, seed, layout, routes, orders per turn, round limit, victory target, orbital support and persistent casualties. **Frontier** starts each fleet at home. **Relief** starts the first two fleets in contested orbit. Choosing an opening position resets control and deployment.
* **Points limit per player** sets a shared ceiling for each commander. Choose **0** for unlimited points. The total includes equipment, custom items and reserves. Fleets and units left out of the campaign cost no points. The limit applies to local games too. You can revise it when creating a lobby, then it stays fixed for that campaign.
* **Worlds** sets names, terrain, coordinates, owners, defence and victory points. Terrain changes appearance. Edit each connection to create choke points. All planets need a route into the network.
* **Forces** sets player names, colours, armies, home worlds and up to eight fleets per player. Each fleet has its own name, starting orbit, attack, armour and hull. Choose a saved roster for this edition or a starter. These are narrative examples. Review custom forces and mission limits with your group.
* **Forces → Starting planets** sets a separate deployment area for each commander. Use **Only** to begin with a single world, tick additional planets or choose **Allow all**. Areas can overlap. Each player needs at least one planet and the defender always keeps the capital available. Fleets and landing forces outside a new area move to an allowed planet. The limits apply during setup only. Planet ownership and normal movement rules still apply in play.
* **Deploy** assigns units to a fleet or a planet. Leave out off-table options that should have no presence on the map. Campaigns take a snapshot of the armies. Later edits to a builder roster leave the campaign unchanged.

Drag the 3D map to orbit. Pinch to zoom and move with two fingers to pan. On a computer use the wheel, arrow keys, Shift plus arrows and Home. Use the expand control for a full-screen map. Shields count units on the surface and ship symbols show how many units are aboard. Colours identify the players. If labels overlap, use the planet list and **Locate**.

### Resolve battles and scoring

Each order costs one action point. Moving crosses one route. In orbit both fleets roll D6 and add their tactic rating. Broadside uses twice attack and beats Screen. Screen uses twice armour and beats Intercept. Intercept uses attack plus armour and beats Broadside. The winning tactic adds 2 to the roll. The loser retreats and takes one damage, or two if behind by at least three. A tie damages both ships. Disabled fleets return home with their cargo.

A hostile fleet blocks landings, embarkation, supply and scoring. Sole orbital control adds the configured bonus to ground VP. The surface owner adds its defence. A wipeout overrides the points result. Defeated survivors evacuate to a nearby friendly fleet. With persistent losses enabled, restore soldiers, damaged weapons and hulls at home or along a secure route.

In Planetary conquest, **Standings** forecasts the end of the round. Only held worlds without enemy troops or active enemy fleets score. Highest total wins at the round limit or once any player reaches the target. Set the target to zero to play every round. A tied lead is a draw.

### Fog of war

The host can check **Fog of war** under **System**, **Realm** or **Invite friends** before creating the room. It starts off and stays fixed for that game. All three editions and campaign modes support fog.

* At the last **Ready**, deployments lock. Each commander sees their own forces and contacts at planets where they have at least one surviving unit on the surface or an operational fleet in orbit. Both give sight of the surface, ships and embarked troops. An empty but operational fleet counts. Planet ownership, disabled ships, casualties, reserves and convoys give no sight on their own.
* **Recon probe · 1 AP** scans an unseen planet one route from an operational fleet. Choose a target from the fleet’s orders or tap a neighbouring planet and select **Send probe**. Your fleet stays put. Every launch costs 1 AP, including a lost probe or an empty scan.
* **Orbital interception** happens automatically before the probe can transmit. If any operational enemy fleets are in orbit at the target, they share one D6 roll per launch. On **5 or 6** they shoot it down. You receive no new intelligence and keep any previous sightings with their original dates. Each commander with a fleet on patrol there gets a private journal entry naming the planet. It omits the sender and launch point. Ground troops and disabled fleets cannot intercept.
* On **1–4** or with no enemy fleet in orbit, only you receive the report of ships, embarked units and ground troops. An empty scan shows a blue-green radar mark with the round. A probe grants no ongoing sight or combat rights. Scan again to refresh the report or move there for direct sight. Your journal keeps the results of earlier launches.
* When your last unit or fleet leaves, an **amber clock** marks the forces you last saw there. **R2 · T3** means round 2, the third commander’s turn. Select the planet to see the commander on duty, enemy fleet names and which troops were on the surface or aboard a ship. The report stays frozen while the enemy moves out of sight. Last-known contacts cannot fight, block landings or be targeted.
* **Units → Show forces → Last known positions** lists your reports. Select a planet there to locate it. If you watch an enemy leave or return and find it gone, its marker clears and you keep the dated report. Spotting that force again replaces the report with a live contact. Each seat has its own history, including while disconnected. Older fog games start recording from the update onward.
* Planet control, routes, commander names, scores and turns stay public. Spectators see no forces. Journals are personal. A host covering an open army sees that army’s perspective during its turn. A friend who claims the seat takes over that view.
* Live fog games require a connection. Rejoin with the same browser to recover your seat. You can download your own journal. Full-map exports, offline copies of live rooms and strategic undo are disabled. Closing the room or letting it expire ends access to the hidden map.
* **Play locally** uses a handoff screen between turns. One trusted device stores the complete game for offline use. Everyone setting up that local game can see the starting positions.

### Invite friends to a live room

1. **Host** — Choose **New campaign**, set the points limit in **System**, then add seats and fleets under **Forces**. Check the starting lists and deployment. Select **Invite friends**, choose your own army, review the limit and starting planets for each player and select **Create lobby → Copy link**. Send the link privately to your players. The starting planets can also be edited here for scenarios that skip the Forces tab.
2. **Players** — Open the invitation in the browser where you built your army, or paste it under **Join with an invite link**. Select **Claim seat → Choose army**. Keep the offered list, select a saved roster for this edition or use **Open file** with an exported `.army.json` file. You can also choose **Build a roster** in the lobby, edit a list and return. Review the points and units, then select **Confirm army**. With fog off everyone can see the confirmed list, including custom items and squad names. Other lists and private codex notes stay on your device.
3. **Deploy** — Select **Deploy** to use the offered army or **Confirm army** to deploy your chosen list. Tap an allowed planet on the map or select its name in your deployment area. Tap its name beside a fleet to enter orbit or beside a unit to land there. The menus can also move units onto your own ships or into reserve when operations are enabled. You can move all active units together. Placements save privately. The map shows only your own forces. Opponents, spectators and the host can see readiness, but their devices do not receive your orders before the reveal.
4. **Ready** — Every seated player, including the host, chooses **Ready** when satisfied. Use **Unready** to make changes while other players are still deploying. The last **Ready** locks all lists and deployments together. Fog games reveal only local contacts. Keep at least one unit deployed. Boarding crews and invasion forces must have troops aboard a ship. In system defence, the defender needs a unit on the capital. A relic bearer must stay deployed.
5. **Reveal and start** — With open seats, the map stays hidden until all seated players are ready and the host confirms **Cover open seats**, or friends fill the seats and ready up. An open army above the limit needs a player to claim it and choose a smaller list. With fog off, expand **Deployment** under any player to review planets, ships, troops and reserves. The host selects **Begin campaign**. Later arrivals can watch or take over an open army in play.
6. The active commander enters orders, tactics, dice and battle results for the table. Other players can inspect the map independently and see updates every few seconds. **End turn** passes command. The host can cover an unclaimed army. Wait for **Live** before leaving the page. A player can leave an army and reclaim it on another device. The host can free a seat if a device is lost.
7. Choose **Campaign → Your campaigns → Rejoin** in the same browser to keep your seat. Use the private link to open the room on another device. The room stays available while the host is away. The host can choose **Live room → Close room for everyone** to delete the shared map. A room expires 30 days after its last campaign update. Keep the invitation before clearing browser data or changing devices. For games without fog, you can also save a local backup.

Anyone with the link can watch the campaign and claim an open seat before lock or during play. Share the link only with trusted friends. It includes the invitation key. The public [room service](https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site) accepts new rooms without an account. It stores seat, turn and revision information to prevent conflicting orders. The initial scenario, offered rosters and permitted worlds are shared. The service withholds each player's submitted deployments from other devices until lock. Earlier lobbies keep their original shared deployment. Books and OCR stay local.

With fog off, the browser encrypts the shared map, armies, notes, battle counters and journal using the invitation key. In fog games the room service acts as referee. It processes the strategic map, names, strengths, orders, results and journal entries to resolve play and return a separate view to each device. Equipment purchases and Battle Mode counters remain encrypted with the invitation key. Equipment is sent per purchase. Seeing one squad from a multipart purchase such as an Infantry Platoon can expose related equipment choices in that purchase. The map and unit cards show only squads in sight.

### Save and play offline

The folder in the campaign header opens **Campaigns**. Progress saves in this browser, including unfinished engagements. For games without fog, after deployments are revealed, use **Export current campaign** and **Import file** to play a separate offline copy. **Journal** saves a readable account. Strategic undo and redo are available during a local session. Files include army choices, player names, unit records and notes. Live rooms require a connection. For games without fog, you can open a local copy if a reconnect fails. Closing a room before reveal discards private orders. Changes in separate copies do not merge back into a room.

## Battle mode

Open a roster with at least one unit and select **Battle mode** above the list. Set the first player and optionally enter the opponent and mission. The app keeps a copy of the army you fielded. You can return to **Builder**, change the list and **Resume battle** with the original force intact.

* **Next phase** moves through both players' turns. The check beside a unit marks it as having acted this phase. Use the filters to find units that are ready, have acted, are in reserve or have been lost.
* **−** removes a model, starting with regular troops. **+** restores a casualty. Tap the count or **Wounds** to choose a specific model, including a wounded officer or gun crew. **Status** tracks conditions and vehicle damage. Clear these markers when their effects expire. Undo and redo are separate from the builder.
* **Command** tracks both scores, objective control and the battle log. Tap a score to enter a number directly. Set scores according to the mission. **Report** saves the log and surviving strength as a text file.
* **End battle** saves a final report. Each roster has one local battle slot, including its report, until you replace it or delete the roster. Roster JSON exports contain the army list only. Play progress stays in the current browser.

Separate cards track Guard platoon squads, dedicated transports and individually identifiable squadron vehicles. Heresy vehicles with hull points show **HP**. Old World champions replace a member of the regiment. Previously saved battles keep their original cards and damage positions.

**Weapons in play** adjusts weapons assigned to models as they fall. Equipment without an individual owner keeps its original count until the unit is destroyed. Mixed vehicle crews can share a card. Use **Damage** or **Status** on a vehicle to mark a weapon destroyed or spent. A grouped mount affects its linked profiles together. The reference sheet keeps the original profiles and starting wargear available.

In your **Shooting** phase, open an officer, select an order and target, then record the result of the tabletop test. Check range and line of sight at the table. Company officers act before platoon officers, with Bastonne last. A double 1 unlocks a free order immediately. A double 6 ends orders for that phase. For Conscripts equipped with **Send in the Next Wave**, use **Destroyed** when the squad is removed. A return action appears at the next friendly Movement phase.

## Linked rules

Tap the shield beside **Quick reference** to search the current army, including named squads, equipment and linked rules. In Battle Mode this uses the force you fielded. Select a unit to inspect its current state. Tap the shield again to search the whole game.

Star a catalogue search result or a linked rule to save it. The star beside the search box lists your favourites for this game. These shortcuts stay on this device and work offline.

Try **Deep Strike → Deep Strike Assault** in Heresy, **Junior Officer → First Rank, FIRE! Second Rank, FIRE! → Orders** in 40K, or **Fireball → Flaming Attacks** in The Old World. Search also understands terms like **Heavy 3** and **FRFSRF**. In the local fifth-edition library, **View original** opens a matched book entry when available.

Links use the active game, the profile field and the source or army when names overlap. A dotted line marks a match. Unclear matches can be looked up with Quick reference. The [supplement source notes](docs/supplement-sources.md) identify five older Warhound headings that use the corresponding Apocalypse mechanics. Void Hardened Armour flags the boarding effects that still need verification. Some Inductii templates point to their associated rules because the catalogue lacks a full template.

Entries marked **Play summary** are short reminders. Heresy weapon types follow the [second-edition shooting guide](https://www.greypaints.com/post/the-horus-heresy-shooting-phase). The reserve reminders cover [Age of Darkness, pp. 310–311](https://studylib.net/doc/28328669/hh-2.0-brb) and the [reserve actions FAQ](https://assets.warhammer-community.com/horusheresy_faqs%26errata_rulebook_eng_24.09-mx5kndri3o.pdf#page=7). Guard tank commanders use the [2009 Imperial Armour update](https://www.tralfazsolutions.com/MegaBattle/IA1update28AUG.pdf#page=29). Fifth-edition codex reminders include the source in the app.

## 40K 5th Edition

Select **40K · 5th** and choose Imperium, Chaos or Xenos. The first visit opens a Space Marines example. Open a unit's **Wargear** and expand a weapon to see its profile. Recognised weapon types such as Rapid Fire and Gauss expand in place. Quick reference searches the full edition. Results include variants from different armies, with the active army prioritised.

### Imperial Guard

Add an **Infantry Platoon** and open either numbered Infantry Squad. Pick a specialist under **Guardsmen** and choose their weapon. The builder adjusts the regulars for you. A weapons team replaces two soldiers. Open the eye for one squad's profile or use **⋯** to rename, duplicate or remove a squad within its limits. The **+** counter adds a fresh squad. The **−** counter removes the last one. Undo reverses a removal.

Each tank and specialist gunner can choose its own weapons. In a Heavy Weapons or Special Weapons Squad, reduce a weapon count to free a slot, then increase another. Three identical weapons are allowed. Use **Quick reference** to follow **Supreme Commander → For the Honour of Cadia! → Fearless** or **Orders → Vox-caster → Leadership Test**.

**Army checks** shows the standard Guard chart, points, squad counts, unique characters and selected equipment, transport and officer restrictions. A platoon fills one Troops slot. Select a missing role to browse other choices, or a unit warning to return to the affected selection. Checks are advisory. Confirm mission exceptions, custom items, Imperial Armour and alliances separately. Allied Guard units get selection checks without a second compulsory chart.

Existing rosters copy shared squad loadouts to each selected squad when opened. A previously oversized weapons team can trigger a warning. Squadron upgrades charged per vehicle now count towards the total.

## Optional personal PDF libraries on Windows

Use this with the local desktop copy only. The public website has no personal book library or PDF upload.

The catalogue works independently of this step. Use a dedicated PDF folder for each game. For fifth edition the indexer recognises `Rulebook 5th.pdf`, `Codex - Space Marines - 2008.pdf`, `Codex - Grey Knights 5th.pdf` and similar filenames. Use the army names in `index_books.py`. The indexer uses Windows English OCR for scans. This setup was tested with Python 3.12. Add `--include-other` to the index command to include supplements with other filenames.

```powershell
python -m pip install --target .cache/pdfdeps pymupdf winrt-Windows.Media.Ocr winrt-Windows.Graphics.Imaging winrt-Windows.Globalization winrt-Windows.Storage.Streams winrt-Windows.Foundation winrt-Windows.Foundation.Collections
python index_books.py "C:\path\to\your\5th edition books"
python prepare.py --game fifth
```

For Heresy or The Old World, run the pair of commands for the game you want. These read **every PDF directly inside the selected folder** and use the filenames as book titles.

```powershell
python index_books.py "C:\path\to\your\Heresy books" --game hh
python prepare.py --game hh
python index_books.py "C:\path\to\your\Old World books" --game tow
python prepare.py --game tow
```

Reload the app. Select **Books** beside Quick reference to browse, filter to a book, search all pages or jump to a PDF page number. The left and right arrow keys turn pages. Click an image to zoom. Escape closes the reader without changing the roster. On a phone use **Reference** then **Books** and **Find**.

Use **Find in books** from a unit or rule. Select the right page, then **Pin this page**. Reopen the link to move or remove the pin. Pins remember the exact scan on this device. A replacement file needs new pins. Fifth edition also has automatic links to specific English printings. Try **Feel No Pain** or **Deep Strike** and select **View original**. Page controls count from the first PDF page, including covers. Automatic recognition can miss words and headings.

The indexer creates private JPEG pages and search text under `data/books/`. Each local catalogue in `data/` also includes the text for its game. Repeat the two commands when adding new books. Existing rendered pages are reused. The latest input folder determines the active library for that game only. To disconnect one library, move its manifest (`manifest.json`, `manifest-hh.json` or `manifest-tow.json`) outside the project and rebuild that catalogue. Keep the entire `data/` directory private.

## Data and accuracy

These are pinned community snapshots. The [Heresy XML catalogue](https://github.com/ColeyD123/horus-heresy-2nd-edition/tree/068ff339b5e97c79c44b77522862da7941eb5315) supplies 29 army catalogues including all 18 Legiones Astartes. The [Old World JSON catalogue](https://github.com/davyalders/Warhammer-The-Old-World/tree/8c53b44a0296fb6b6ef3d8e75febc72b9377164e) supplies 47 catalogues including alternate lists and Renegades variants. Thanks to the BattleScribe, BSData and New Recruit community contributors.

The [40K 5th Edition XML catalogue](https://github.com/Pres323/WH40K5E-ImperialGuard/tree/00f7ae247fbaf7388fa85f47e4f9eab7bb315828) supplies 639 unit entries across 22 lists. These include Witch Hunters and five Imperial Armour lists. Additional Forge World units are grouped under Imperial Armour. Dedicated transports are usually options inside a unit. The importer filters out marked homebrew options and Apocalypse roles. Independent catalogue entries and optional PDF search results can differ.

The app calculates points and implements common defaults, swaps, min/max choices, quantity scaling and some conditional modifiers. The builder allows narrative combinations. Check special force charts, allies, Rites of War, restricted entries, cross-unit unlocks, magic item budgets, unusual price or stat modifiers and errata against your books. Profile and rule coverage depends on the source files. Portraits represent broad unit types.

## Sharing the project

Share the source, original artwork, tests and font licenses. Keep **data/**, **.cache/**, PDFs, screenshots of books and personal roster and campaign exports local. Generated folders, exports and PDFs are excluded by `.gitignore`. This project makes no claim to the names, game rules or catalogue contents. It is unaffiliated with Games Workshop.

GitHub Actions builds the Pages site on pushes to `main`. The build runs `python publish.py` against pinned community sources, checks the output and deploys only `dist/site/`. It never copies the desktop `data/` directory. The hosted app contains structured roster data and reference locations. The browser fetches the community descriptions directly from the pinned files on raw.githubusercontent.com, verifies their SHA-256 hashes and saves them for offline access. No roster contents are sent in those requests.

The [artwork notes](assets/ART.md) include the image prompts. Fonts are provided with their SIL Open Font License notices.

## Checks

Run `node --test tests/campaign-state.cjs tests/campaign-modes.cjs tests/campaign-logistics.cjs tests/campaign-support.cjs tests/campaign-muster.cjs tests/campaign-fog.cjs tests/campaign-terrain.cjs tests/campaign-supply.cjs tests/campaign-orders.cjs` for campaign rules and all-list coverage. With Playwright and Chrome installed, `node tests/campaign.cjs` runs the campaign from setup to victory. `node tests/campaign-battle.cjs` checks isolated ground deployments, reports and wounds. Both browser checks also run in the full desktop and Pages tests.

Run `node tests/map-orders.cjs` to exercise mouse and touch deployment, movement on all three maps, warband splitting, transfer, merging and fog of war. Use `node tests/realm.cjs` to check Old World setup, field battles, raids, mounted scouts and mobile controls. Run `node tests/realm-weather.cjs` for seasons, terrain, ambushes and patrols. Run `node tests/supply-browser.cjs` for token taps, winter losses and private supply train raids. Use `node tests/operations-browser.cjs` to play The Siege of Greyford and The Vesper Run, `node tests/relic-battle.cjs` to check Leadership and morale, and `node tests/campaign-atlas.cjs` to check strategic markers, site effects and the Standings ledger.

Use Node 24 to run `node --test tests/rooms.cjs` against an in-memory database. With Playwright and Chrome, run `node tests/modes-browser.cjs` for shipboard missions and defence, then `node tests/campaign-launch.cjs` after a public build to check offline upgrades. Run `node tests/fog.cjs --local` for offline handoff. The optional `node tests/lobby.cjs` checks joining, roster privacy, points limits, starting zones, hidden orders, concurrent deployments, readiness and handoff. Add `--fog` to the lobby test to check independent roster uploads and disjoint deployment areas. `node tests/live.cjs` checks shared play. `node tests/four-commanders.cjs` deploys four players simultaneously in Heresy and The Old World. `node tests/fog.cjs` checks three independent fog views and `node tests/fog-boarding.cjs` checks battle recovery and a covered seat. Run `node tests/probe.cjs` for private reconnaissance in a live room or add `--local` to check offline play. Live tests use temporary rooms on the deployed service, isolated browser profiles and synthetic armies.

To build the standalone room worker, run `python rooms/bundle.py path/to/worker/index.js` with the destination in the room service checkout. It includes the same campaign rules tested in the browser. The worker requires the existing D1 binding and schema from `rooms/drizzle`. GitHub Pages serves only the client.

After catalogue setup, run `node --test tests/rosters.cjs tests/references.cjs tests/loadouts*.cjs tests/validation*.cjs tests/battle-*.cjs` with Node 22 or newer to verify starting entries, rule links, equipment, search, pricing, older rosters, army checks and battle tracking. For optional browser tests, install Playwright in a development environment, have Chrome available, and run `node tests/browser.cjs`. The tests launch a separate temporary profile and write screenshots under `.cache/`. With the optional PDF dependencies on Windows, run `python tests/private_library.py` then `node tests/private-reader.cjs` to check generated text and scanned pages in a separate test library.

For the codex, run `node --test tests/codex-data.cjs tests/codex-rules.cjs tests/codex-coverage.cjs`. With Playwright, `node tests/codex-layout.cjs` lays out every default unit on both paper sizes and checks for overflow. `node tests/codex.cjs` saves three illustrated examples, their editable roster files and a low-ink example in `dist/`. The examples use fictional campaign details.

For the web version run `python publish.py`, `node --test tests/public.cjs` and `node tests/pages.cjs`. The last test serves the public folder on localhost, loads the references in Chrome and reopens the app offline. Set `PAGES_URL` to test a deployed copy.
