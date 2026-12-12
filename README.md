# Studio Collab for Safelight

Work on one shoot as a team. When shooting, culling, editing and export are
split between people, Studio Collab keeps everyone's Safelight in step:

- **Ratings, flags, colour labels and keywords**, as soon as they change.
- **Develop edits**, merged per setting: Ana's exposure and Ben's white
  balance on the same photo both survive. A teammate's edit lands as one new
  step in your history, so you can undo it. While you have that photo open in
  Develop, their edit waits: the panel says "Ben changed this photo's edit."
  and it is applied when you leave the photo, or straight away with **Apply
  their edit**.
- **Team collections** everyone shares, with a grid filter to show one.
- **Stages**: each photo moves from Shot to Culled, Edited and Exported as the
  team works (or set it by hand), with a grid filter by stage.
- **Who is where**: a line under the Library toolbar and the panel show who is
  culling or editing which photo, and the panel warns "Being edited by Ana"
  before you start on the same one. Nothing is locked.
- **Sending work**: "Send to Ben for editing" assigns the selected photos to
  Ben and sets their stage to match; Ben's **Assigned to me** grid filter
  shows his list. Thumbnails show each photo's stage and the initials of
  whoever it is assigned to.
- **Review notes** pinned to a point of the photo, with replies under them,
  resolved when done. They show as numbered pins over the photo in Develop.
- **Activity**: who changed what and when, newest first. Click a line to open
  its photo, or to select the photos it names.
- **Shared branches** of the project history: a teammate tries a look on a
  branch, shares it, and the lead tries it or merges it. Opening one uses the
  extension versions it was made with, so everyone sees the same render.

Nobody has to host anything. **Teammates connect to each other directly**, so a
change shows on everyone else's screen within about a second. Behind that,
the room keeps its record in something the studio already has, which also
catches up whoever was away and carries changes to anyone who can't connect
directly:

| | Shared folder | Relay (optional) |
|---|---|---|
| What | A folder Google Drive, OneDrive, Dropbox, Syncthing or a NAS keeps the same on every computer | A small server your studio runs: on Cloudflare's free plan, or any computer with Node or Docker |
| For teammates who can't connect directly | Seconds to minutes, as fast as the sync tool | Within a second or two |
| Setup | Pick the folder | Deploy once, then enter its address |

The panel shows, for each teammate, how their changes reach you: **direct**
(with the round trip, such as "direct, 12 ms"), **relay**, or **via folder,
slower**.

Everything that leaves your computer is encrypted with the room code (AES-256-GCM).
The shared folder's provider and the relay only ever see sealed data:
not your photos' names, your ratings, your keywords or your edits. Your photos
themselves stay where your team keeps them; Studio Collab never copies them.

Needs Safelight 3.2.11.

## Before you start

- Everyone opens **the same shoot folder** as the project: the one on the NAS,
  or their copy of one a sync tool keeps. Photos are matched by their path in
  that folder. Someone who opened it a level up or down is matched by file
  name, size and capture time instead.
- **Each computer keeps its own catalogue.** When you create or join a room,
  and whenever you open its project, Safelight keeps the project's catalogue,
  project history and previews in this computer's own data instead of in the
  shoot folder's `.safelight`, so the computers never write over each other's.
  The first time, it copies what the shoot folder's catalogue and history hold,
  so nothing you had is lost; the shoot folder's `.safelight` is left as it
  was. Only the photos are shared, and the room carries the team's changes.
  Preferences ▸ Previews says when the open project's catalogue is kept on
  this computer.
- Each person sets **their name** and **role** at the top of the Studio
  Collab panel (open it from the View menu if it isn't showing).
- Everyone in a room should run the same version of Studio Collab. A member
  still on 1.0 keeps syncing ratings, edits and the rest, but doesn't see
  assignments, notes or branches, and keeps writing the shoot folder's
  `.safelight`. While one is in the room, the shared folder isn't compacted
  (see [Keeping the record small](#keeping-the-record-small)), but a 1.0
  member joining for the first time after a compaction misses what it stands
  in for. A team with members on 1.0 and 1.1 must have the room made on 1.0:
  see [Shared folder](#shared-folder).

## Working as a team

**Sending photos.** Select photos, then in the panel's photo section pick a
teammate and what the photos are for (culling, editing or export) and click
**Send**. The photos are assigned to that teammate, and a photo not that far
on yet moves to the stage before the work: sent for editing, a photo is
Culled, and it moves to Edited by itself once it has been edited. A photo
already there or further on keeps its stage. Pick **Nobody** to take photos off
everyone's list. Turn on **Grid ▸ Assigned to me** to see only your list.

**Review notes.** Open a photo in Develop and click **Notes ▸ Add note**, then
click the photo where the note belongs and write it. Everyone sees a
numbered pin there and the note in the panel; click a note to see its
thread, reply, and resolve it with ✓ when it's done. Pins stay on their spot
of the photo through zoom, crop and straighten.

**Activity.** The panel lists who changed what, newest first: ratings, flags,
labels, keywords, edits, stages, assignments, notes, collections and shared
branches. Each line starts with the photo it's about ("2 photos" for
several); click it to open that photo or select those photos. Hover a line
for all of it.

**Thumbnails.** Each photo past Shot shows its stage, and a photo assigned to
someone shows their initials. Either can be turned off in Preferences ▸
Extensions ▸ Studio Collab.

## Shared branches

Studio Collab works with the project's history (Safelight's own git history of
the catalogue). Each computer has its own history of the project, kept with
its catalogue; the first time, it starts from the history the shoot folder
held. Branches pass between computers through the room. The room follows one
branch of everyone's history, `main` (or, where the room's maker had no
`main`, the branch they were on). If you join while on another branch, the
room waits for you: **Back to the room** switches to its branch. The panel's
**Branches** section:

- **Start project history**, where the project has none yet.
- **Start** a new branch from the look as it is now, to work on a look apart
  from the room. While you're on any branch other than the room's, nothing you change
  reaches the room and the room's changes wait for you. **Save** commits the
  look on the branch; **Back to the room** switches back, and the room's
  changes are written over what the branch showed.
- **Share** one of your branches. Teammates see it in the list.
- **Try** a teammate's branch: Studio Collab fetches it from them (only the
  commits you don't have yet), makes a branch of your own from it and opens
  its last commit with the extension versions it was made with. **Back to the
  room** when you're done looking.
- **Merge** a teammate's branch into the branch you're on. On the room's
  branch, what the merge changes reaches the room as your changes, so the
  lead merging a look gives it to everyone. Settings both sides changed keep
  the newer change; the panel says how many. A branch you have merged shows
  "merged" until its owner adds to it.

A branch comes from the teammate who shared it, so they need to be connected
(directly, or through the relay's live connection) or reachable through the
shared folder, which takes as long as the sync tool. A relay checked every
few seconds can't pass a branch on; a direct connection or the shared folder
still can. If they go quiet for ten minutes, the panel says so; ask again
once they're back.

You can switch branches from any history panel, not only this one: Studio
Collab pauses before the switch writes anything, and resumes once you're back
on the room's branch. Restoring or merging while on the room's branch is a
change of yours, and reaches the room. If the room's branch is renamed or
removed, the panel offers to follow the branch you're on instead. Where the
project's folder or open is read-only, the branch controls are off, with the
reason on hover.

When you set your name in the panel, Studio Collab also makes it the name the
project history records (Preferences ▸ Previews ▸ Your name). Turn off **Use
my Studio Collab name for project history** in Preferences ▸ Extensions ▸
Studio Collab to keep them apart.

## Direct connections

Each computer opens a WebRTC data channel to each teammate's. On the same
network they connect at once; over the internet, through home and office
routers, most do too. To find each other, the computers leave sealed notes
for each other on free public servers (Nostr relays and WebTorrent
trackers), on your relay if you have one, and in the shared folder. The notes
are encrypted with the room code; the servers can't read them.

Two computers behind strict routers (symmetric NAT) sometimes can't connect
directly. Their changes still arrive, by relay or through the folder, and the
panel says so. A studio that runs a TURN server can enter it under
**Connections ▸ TURN server** to connect those too.

**What connecting directly reveals:**

- Teammates (anyone with the room code) see each other's public IP address.
- The public Nostr relays and trackers see your public IP address, that you
  use a room tag, which changes every day, and when. They never see the room's
  name, your photos, ratings or edits, or anything in the notes.
- The STUN servers that tell a computer its public address (Google's and
  Cloudflare's) see your IP address and that you use WebRTC.

Turn **Connections ▸ Find teammates over the internet** off to keep the
public relays and trackers out of it. Teammates then find each other through
your relay, or through the shared folder (which takes as long as the sync
tool, after which the connection is direct).

## Shared folder

Everyone may open the same shoot folder, on a NAS everyone mounts or in a
folder a sync tool (Google Drive, OneDrive or SharePoint, Dropbox, Syncthing)
keeps the same on every computer. Each computer keeps its own catalogue and
history of it (see [Before you start](#before-you-start)), so only the photos
are shared.

1. Pick a folder the whole team syncs or mounts for the room's record. It can
   be the shoot folder itself.
2. The first person opens the shoot in Safelight, then in the Studio Collab
   panel: **Create a room ▸ Shared folder ▸ Choose folder…**, picks their copy
   of the shared folder, and clicks **Create room**.
3. They click **Copy room code** and send the code to the team privately (a
   direct message or a password manager, not a public channel).
4. Everyone else opens the shoot, then **Join a room**, pastes the code, picks
   *their own* copy of the shared folder, and clicks **Join room**.

Studio Collab writes into a hidden folder, `.studio-collab/<room>/members/<computer>/`,
in that folder, so a room kept in the shoot folder never shows in Safelight's
Folders. Each computer writes only its own files, so the sync tool never has
to choose between two versions. Conflicted copies, files that arrive late or
cut off, and temp files are all handled. A branch passed to one teammate
through the folder sits in the sender's `parcels` folder until it has arrived,
an hour at most.

Rooms made by Studio Collab 1.0 are in `studio-collab/<room>/` (not hidden).
1.1 joins such a room where it is and reads both places, so **a team with
members on 1.0 and 1.1 makes the room on a 1.0 computer**: everyone then
writes to `studio-collab/`, which 1.0 reads. A room made on 1.1 is hidden,
and members on 1.0 can't see it.

Tips:

- With Google Drive for desktop or OneDrive, keep the folder **available
  offline** (or "always keep on this device") so changes don't wait on a
  download.
- Teammates who are connected directly get changes at once; the folder's
  speed matters for the others and for catching up.

## Relay

The relay is a mailbox for sealed entries: it numbers them, keeps them and
passes them on. It can't read any of them.

### Relay on Cloudflare (free plan)

Uses a Worker and one Durable Object per room. An idle room sleeps and costs
nothing.

1. Make a free Cloudflare account and install Node 22 or later.
2. From this repository's `relay/cloudflare` folder:

   ```sh
   npx wrangler login
   npx wrangler deploy
   ```

3. Wrangler prints the address, such as
   `https://studio-collab-relay.<you>.workers.dev`. That is the relay address.
   A custom domain can be added in the Cloudflare dashboard.
4. Optional: once your room exists, lock the relay to it. The panel shows the
   room id under the room's status (it isn't secret). Set `ALLOWED_ROOMS` in
   `wrangler.toml` to it and deploy again.

### Relay on your own computer, NAS or server (Node or Docker)

Node 22 or later, no packages:

```sh
PORT=8787 DATA_DIR=./data node relay/node/server.mjs
```

Or Docker, from this repository's root:

```sh
docker build -t studio-collab-relay -f relay/node/Dockerfile .
docker run -d --name studio-collab-relay -p 8787:8787 -v studio-collab-data:/data studio-collab-relay
```

Safelight reaches a relay only at an `https://` address, so put it behind
HTTPS: a reverse proxy with a certificate (Caddy does it in two lines:
`relay.your-studio.com { reverse_proxy localhost:8787 }`), or a tunnel such as
Cloudflare Tunnel or Tailscale Funnel. Rooms are kept in `DATA_DIR` and read
back when the relay restarts. `ALLOWED_ROOMS=<id>,<id>` locks it to your rooms.

### Joining through a relay

1. In the panel: **Create a room** (or **Join a room** with the code) **▸
   Relay**, enter the relay address, click **Allow address** and allow it in
   Safelight's dialogue, then **Create room** / **Join room**.
2. The room works straight away, checking the relay every few seconds.
3. Click **Use a live connection** in the panel
   and allow it. After you restart Safelight, the relay is live too, and it
   also helps teammates find each other for direct connections.

The relay's address can be changed or disconnected on the extension's page in
the Extensions window.

### Limits

Per room, the relay keeps up to 64 MiB and 200,000 entries; each entry is at
most 256 KiB. Compaction (below) keeps a busy room well under that. A full
room says so in the panel: make a new room for the next shoot.

## Keeping the record small

Every change is kept in the room's record so that whoever was away can catch
up. Studio Collab compacts that record by itself: after a couple of thousand
changes, a computer writes a snapshot of where things stand and the changes
it stands in for are removed. In a shared folder each computer compacts its
own files, once everyone in the room is on 1.1 and has caught up with them;
on a relay the relay drops the old entries. Nobody has to do anything, and
the result is the same on every computer.

A relay deployed before Studio Collab 1.1 doesn't compact or pass branches
on: deploy it again (the steps above) to get both. Until then the room works
as before, and the panel's Connections section says the record isn't being
kept small.

## Security

- **The room code is the key.** Anyone with it can read and change the
  room. Share it privately. Safelight keeps it in your computer's keychain
  where it can, otherwise in the extension's
  settings.
- Without the code, someone who can reach the shared folder or the relay can't
  read anything or add a change: every entry is encrypted and checked, and
  anything that doesn't check out is turned away and counted in the panel.
  They can delete files, which shows as people going quiet.
- To remove someone from a room, make a new room and share its code with the
  others. Everyone's catalogue already holds the room's state, so nothing is
  lost.
- A computer whose clock runs more than 10 minutes ahead has its changes held
  until its clock is right; the panel names it.

## Languages

From 1.2.0, on Safelight 3.2.11 or newer, the panel, the presence line, the thumbnail badges, the note pins and Preferences ▸ Studio Collab follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names and the project history's commit messages stay in English, because they are saved; why a teammate's Safelight couldn't send a branch travels in English and shows in yours. Names, branch names, collection names and keywords show as the team typed them.

## What isn't synced

Rotation, stacks, creating virtual copies, file moves and renames (the
shared drive carries those), presets, and the Collections extension's own
collections (Studio Collab's team collections are separate; sharing those
needs a change to Collections, described in the design notes). A develop
setting bigger than 200 KB (a very large mask, say) stays on the computer that
made it.

## Development

```sh
npm install
npm run check   # typecheck, build, and every test
```

The tests run the Node relay on a local port, the Cloudflare relay against
stand-ins for its storage and sockets, the shared-folder transport against a
temp folder with the things sync tools do, direct connections over real
WebRTC on loopback (`node-datachannel`, a development dependency only), and
signalling through in-memory stand-ins for a Nostr relay and a tracker. No
test reaches a public server. The design is in
[docs/SPEC.md](docs/SPEC.md).

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE). The bundle includes MIT-licensed
code from `@noble/curves` and `@noble/hashes`; see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
