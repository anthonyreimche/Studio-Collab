//#endregion
//#region src/i18n.ts
var e = {
	"Connected directly to {direct} of {count} teammates": {
		one: "Connected directly to {direct} of {count} teammate",
		other: "Connected directly to {direct} of {count} teammates"
	},
	"{count} changes waiting to be sent": {
		one: "{count} change waiting to be sent",
		other: "{count} changes waiting to be sent"
	},
	"{count} entries turned away: not sealed with this room's code": {
		one: "{count} entry turned away: not sealed with this room's code",
		other: "{count} entries turned away: not sealed with this room's code"
	},
	"{count} photos": {
		one: "{count} photo",
		other: "{count} photos"
	},
	"{count} replies": {
		one: "{count} reply",
		other: "{count} replies"
	},
	"Caught up: {names} changed {count} photos while you were away.": {
		one: "Caught up: {names} changed {count} photo while you were away.",
		other: "Caught up: {names} changed {count} photos while you were away."
	},
	"Shared {name}, with your unsaved changes to {count} photos saved first.": {
		one: "Shared {name}, with your unsaved changes to {count} photo saved first.",
		other: "Shared {name}, with your unsaved changes to {count} photos saved first."
	},
	"Saved and shared your changes to {count} photos on {name}.": {
		one: "Saved and shared your changes to {count} photo on {name}.",
		other: "Saved and shared your changes to {count} photos on {name}."
	},
	"Merged: {count} photos changed.": {
		one: "Merged: {count} photo changed.",
		other: "Merged: {count} photos changed."
	},
	"{count} settings changed on both sides kept the newer change.": {
		one: "{count} setting changed on both sides kept the newer change.",
		other: "{count} settings changed on both sides kept the newer change."
	},
	"{count} photos aren't in this catalogue under the same id and stayed as they were.": {
		one: "{count} photo isn't in this catalogue under the same id and stayed as they were.",
		other: "{count} photos aren't in this catalogue under the same id and stayed as they were."
	},
	"{count} photos have changes teammates don't have yet: save them to the branch and share them": {
		one: "{count} photo has changes teammates don't have yet: save them to the branch and share them",
		other: "{count} photos have changes teammates don't have yet: save them to the branch and share them"
	}
}, t = new Intl.PluralRules("en");
function n(n, r) {
	let i = Object.hasOwn(e, n) ? e[n] : void 0, a = r?.count;
	return (i ? typeof a == "number" ? i[t.select(a)] ?? i.other : i.other : n).replace(/\{(\w+)\}/g, (e, t) => r?.[t] === void 0 ? e : String(r[t]));
}
var r = null;
function i(e) {
	r = e;
}
var a = (e, t) => r ? r.t(e, t) : n(e, t);
function o() {
	return r ? r.useT() : a;
}
function s(e) {
	let t = r?.language() ?? "en";
	return new Intl.ListFormat(t === "en" ? "en-CA" : t, { type: "conjunction" }).format(e);
}
//#endregion
//#region src/crypto/base64.ts
var c = /^[A-Za-z0-9_-]*$/;
function l(e) {
	let t = "";
	for (let n of e) t += String.fromCharCode(n);
	return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function u(e) {
	if (!c.test(e) || e.length % 4 == 1) return null;
	let t = e.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - e.length % 4) % 4);
	try {
		let e = atob(t), n = new Uint8Array(e.length);
		for (let t = 0; t < e.length; t++) n[t] = e.charCodeAt(t);
		return n;
	} catch {
		return null;
	}
}
//#endregion
//#region src/crypto/room.ts
var d = "slc1-", f = /^slc1-[A-Za-z0-9_-]{43}$/, p = new TextEncoder().encode("safelight-studio-collab/1"), m = "s1.", h = 12;
function g() {
	return d + l(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
}
function _(e) {
	let t = e.trim();
	return f.test(t) ? t : null;
}
async function v(e, t, n) {
	let r = await crypto.subtle.deriveBits({
		name: "HKDF",
		hash: "SHA-256",
		salt: p,
		info: new TextEncoder().encode(t)
	}, e, n * 8);
	return new Uint8Array(r);
}
var y = (e) => [...e].map((e) => e.toString(16).padStart(2, "0")).join("");
async function b(e) {
	let t = u(e.slice(5));
	if (!t) throw Error(a("Not a room code"));
	let n = await crypto.subtle.importKey("raw", t, "HKDF", !1, ["deriveBits"]), [r, i, o] = await Promise.all([
		v(n, "room-id", 16),
		v(n, "seal-key", 32),
		v(n, "relay-token", 32)
	]), s = await crypto.subtle.importKey("raw", i, "AES-GCM", !1, ["encrypt", "decrypt"]);
	return {
		roomId: y(r),
		relayToken: l(o),
		sealKey: s
	};
}
var x = (e) => new TextEncoder().encode(`studio-collab/1/${e}`);
async function S(e, t) {
	let n = crypto.getRandomValues(new Uint8Array(h)), r = new TextEncoder().encode(JSON.stringify(t)), i = await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv: n,
		additionalData: x(e.roomId)
	}, e.sealKey, r);
	return `${m}${l(n)}.${l(new Uint8Array(i))}`;
}
async function C(e, t) {
	if (!t.startsWith(m)) return null;
	let [n, r, i] = t.slice(3).split(".");
	if (i !== void 0 || !n || !r) return null;
	let a = u(n), o = u(r);
	if (!a || a.length !== h || !o) return null;
	try {
		let t = await crypto.subtle.decrypt({
			name: "AES-GCM",
			iv: a,
			additionalData: x(e.roomId)
		}, e.sealKey, o);
		return JSON.parse(new TextDecoder().decode(t));
	} catch {
		return null;
	}
}
//#endregion
//#region src/sync/clock.ts
var w = 6e5;
function T(e, t) {
	return e ? t ? e[0] === t[0] ? e[1] > t[1] : e[0] > t[0] : !0 : !1;
}
function E(e) {
	return Array.isArray(e) && e.length === 2 && typeof e[0] == "number" && Number.isFinite(e[0]) && typeof e[1] == "string";
}
var D = class {
	last = 0;
	by;
	now;
	constructor(e, t = Date.now, n = 0) {
		this.by = e, this.now = t, this.last = n;
	}
	next() {
		return this.last = Math.max(this.now(), this.last + 1), [this.last, this.by];
	}
	observe(e) {
		e && e[0] > this.last && (this.last = e[0]);
	}
	tooFarAhead(e) {
		return e[0] > this.now() + w;
	}
	get lastAt() {
		return this.last;
	}
}, ee = [
	"shooter",
	"culler",
	"editor",
	"exporter"
], te = /^[pc]:./, ne = 512, re = (e) => typeof e == "object" && !!e && !Array.isArray(e), O = (e, t = ne) => typeof e == "string" && e.length <= t, ie = (e) => typeof e == "number" && Number.isInteger(e) && e >= 1, ae = (e) => ee.some((t) => t === e);
function oe(e, t = 0) {
	return t > 32 ? !1 : e === null || typeof e == "string" || typeof e == "boolean" ? !0 : typeof e == "number" ? Number.isFinite(e) : Array.isArray(e) ? e.every((e) => oe(e, t + 1)) : re(e) && Object.values(e).every((e) => oe(e, t + 1));
}
function se(e) {
	return Array.isArray(e) && e.length === 3 && O(e[0], 2048) && te.test(e[0]) && O(e[1]) && e[1] !== "" && oe(e[2]);
}
function ce(e) {
	return Array.isArray(e) && e.length === 4 && se(e.slice(0, 3)) && E(e[3]);
}
function le(e) {
	let t = {};
	if (re(e)) for (let [n, r] of Object.entries(e)) O(r) && (t[n] = r);
	return t;
}
function ue(e) {
	let t = {};
	if (re(e)) for (let [n, r] of Object.entries(e)) n && O(n, 64) && ie(r) && (t[n] = r);
	return t;
}
function de(e, t) {
	return !Array.isArray(e.regs) || !e.regs.every(ce) ? null : {
		v: 1,
		kind: "state",
		by: t,
		regs: e.regs,
		fp: le(e.fp),
		seen: ue(e.seen)
	};
}
function fe(e, t) {
	return !O(e.to, 64) || e.to === "" || !("body" in e) || !oe(e.body) ? null : {
		v: 1,
		kind: "parcel",
		by: t,
		to: e.to,
		body: e.body
	};
}
function pe(e, t) {
	return !ie(e.seq) || !E(e.at) || e.at[1] !== t || !Array.isArray(e.ch) || !e.ch.every(se) ? null : {
		v: 1,
		kind: "ops",
		by: t,
		name: O(e.name, 80) ? e.name : "",
		seq: e.seq,
		at: e.at,
		ch: e.ch,
		fp: le(e.fp),
		...e.quiet === !0 ? { quiet: !0 } : {}
	};
}
function me(e, t) {
	return typeof e.wall != "number" || !Number.isFinite(e.wall) ? null : {
		v: 1,
		kind: "presence",
		by: t,
		name: O(e.name, 80) ? e.name : "",
		role: ae(e.role) ? e.role : "",
		module: O(e.module, 64) ? e.module : "",
		photo: O(e.photo, 2048) ? e.photo : "",
		editing: e.editing === !0,
		wall: e.wall,
		app: O(e.app, 32) ? e.app : "",
		seen: ue(e.seen),
		...e.left === !0 ? { left: !0 } : {},
		...typeof e.every == "number" && Number.isInteger(e.every) && e.every >= 1e3 && e.every <= 6e5 ? { every: e.every } : {}
	};
}
function he(e) {
	return !re(e) || e.v !== 1 || !O(e.by, 64) || e.by === "" ? null : e.kind === "ops" ? pe(e, e.by) : e.kind === "presence" ? me(e, e.by) : e.kind === "state" ? de(e, e.by) : e.kind === "parcel" ? fe(e, e.by) : null;
}
//#endregion
//#region src/settings.ts
var k = "studio-collab", ge = "profile", _e = "room", ve = "members", ye = "autoStage", be = "realtime", xe = "trunks", Se = "historyName", Ce = "badgeStage", we = "badgeAssignee", Te = "notesOnPhoto", Ee = [
	{
		key: Se,
		label: "Use my Studio Collab name for project history",
		type: "boolean",
		default: !0
	},
	{
		key: Ce,
		label: "Show each photo's stage on its thumbnail",
		type: "boolean",
		default: !0
	},
	{
		key: we,
		label: "Show who a photo is sent to on its thumbnail",
		type: "boolean",
		default: !0
	},
	{
		key: Te,
		label: "Show review notes on the photo in Develop",
		type: "boolean",
		default: !0
	}
], De = "room-code", A = (e) => typeof e == "object" && !!e && !Array.isArray(e), j = (e) => typeof e == "string" ? e : "", Oe = (e) => ee.some((t) => t === e);
function ke(e) {
	let t = e.get(ge, null);
	return A(t) ? {
		name: j(t.name).slice(0, 80),
		role: Oe(t.role) ? t.role : ""
	} : {
		name: "",
		role: ""
	};
}
function Ae(e, t) {
	e.set(ge, {
		name: t.name.slice(0, 80),
		role: t.role
	});
}
function je(e) {
	let t;
	try {
		t = new URL(e.trim());
	} catch {
		return null;
	}
	return t.protocol !== "https:" || t.username || t.password || t.search || t.hash ? null : `${t.origin}${t.pathname.replace(/\/+$/, "")}`;
}
var Me = (e) => new URL(e).origin.replace(/^https:/, "wss:");
function Ne(e) {
	let t = e.get(_e, null);
	if (!A(t)) return null;
	let n = t.keychain === !0, r = n ? "" : _(j(t.code));
	if (r === null) return null;
	let i = {
		code: r,
		keychain: n,
		project: j(t.project)
	};
	if (t.transport === "folder" && j(t.folderToken)) return {
		...i,
		transport: "folder",
		folderToken: j(t.folderToken),
		folderLabel: j(t.folderLabel)
	};
	let a = je(j(t.relayUrl));
	return t.transport === "relay" && a ? {
		...i,
		transport: "relay",
		relayUrl: a
	} : null;
}
function Pe(e, t) {
	e.set(_e, t);
}
function Fe(e, t) {
	let n = e.get(ve, {}), r = {};
	if (A(n)) for (let [e, t] of Object.entries(n)) typeof t == "string" && /^[0-9a-f]{16}$/.test(t) && (r[e] = t);
	let i = r[t];
	if (i) return i;
	let a = [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(8))].map((e) => e.toString(16).padStart(2, "0")).join("");
	return e.set(ve, {
		...r,
		[t]: a
	}), a;
}
var Ie = (e) => e.get(ye, !0) !== !1, Le = (e, t) => e.get(t, !0) !== !1;
function Re(e, t) {
	let n = e.get(xe, null), r = A(n) ? n[t] : void 0;
	return typeof r == "string" ? r : "";
}
function ze(e, t, n) {
	let r = e.get(xe, null), i = {};
	if (A(r)) for (let [e, t] of Object.entries(r)) typeof t == "string" && (i[e] = t);
	e.set(xe, {
		...i,
		[t]: n
	});
}
function Be(e) {
	let t = e.trim();
	return /^turns?:[^\s'"]+$/i.test(t) ? t : null;
}
function Ve(e) {
	let t = e.get(be, null);
	if (!A(t)) return {
		publicSignalling: !0,
		turn: null
	};
	let n = A(t.turn) ? t.turn : null, r = n ? Be(j(n.url)) : null;
	return {
		publicSignalling: t.publicSignalling !== !1,
		turn: n && r ? {
			url: r,
			username: j(n.username),
			credential: j(n.credential)
		} : null
	};
}
function He(e, t) {
	e.set(be, t);
}
//#endregion
//#region src/sync/catalog-sync.ts
var Ue = [
	"shot",
	"culled",
	"edited",
	"exported"
], We = [
	"none",
	"pick",
	"reject"
], Ge = [
	"none",
	"red",
	"yellow",
	"green",
	"blue",
	"purple"
], Ke = (e) => typeof e == "string" && We.some((t) => t === e), qe = (e) => typeof e == "string" && Ge.some((t) => t === e), Je = (e) => typeof e == "number" && Number.isInteger(e) && e >= 0 && e <= 5, Ye = (e) => typeof e == "string" && Ue.some((t) => t === e), Xe = (e) => Ye(e) ? Ue.indexOf(e) : 0, Ze = 20, Qe = 100, $e = "Original", et = (e) => e === "rating" || e === "flag" || e === "label" || e.startsWith("kw/");
function M(e) {
	let t = e.relPath.replace(/\\/g, "/").normalize("NFC");
	return e.copyOf ? `p:${t}#copy:${e.copyName ?? "copy"}` : `p:${t}`;
}
function tt(e) {
	return [
		e.filename,
		e.fileSize,
		e.exif.dateTimeOriginal ?? "",
		e.exif.subSecTimeOriginal ?? ""
	].join("|");
}
var nt = (e) => JSON.stringify(e ?? null), rt = (e) => typeof e == "object" && !!e && !Array.isArray(e);
function N(e, t) {
	let n = (e, t) => rt(t) ? Object.fromEntries(Object.entries(t).sort(([e], [t]) => e < t ? -1 : +(e > t))) : t;
	return JSON.stringify(e ?? null, n) === JSON.stringify(t ?? null, n);
}
function it(e) {
	return e === null || typeof e == "string" || typeof e == "boolean" ? !0 : typeof e == "number" ? Number.isFinite(e) : Array.isArray(e) ? e.every(it) : typeof e == "object" && e !== void 0 && Object.values(e).every(it);
}
var at = class {
	opts;
	byKey = /* @__PURE__ */ new Map();
	byFingerprint = /* @__PURE__ */ new Map();
	keyOf = /* @__PURE__ */ new Map();
	indexedFrom = null;
	links = null;
	lastSeen = /* @__PURE__ */ new Map();
	settleTimer = null;
	editTimers = /* @__PURE__ */ new Map();
	unsubscribe = null;
	running = !1;
	paused = !1;
	seedOnResume = !1;
	resuming = null;
	startup = [];
	offline = [];
	writing = /* @__PURE__ */ new Map();
	deferred = /* @__PURE__ */ new Set();
	oversized = /* @__PURE__ */ new Set();
	editBase = /* @__PURE__ */ new Map();
	listeners = /* @__PURE__ */ new Set();
	constructor(e) {
		this.opts = e;
	}
	get state() {
		return this.opts.engine.state;
	}
	recordOfflineChanges() {
		this.opts.engine.needsSeed || this.paused || (this.offline = this.opts.catalog.photos().map((e) => ({
			photo: e,
			changes: this.metadataChanges(e, !1)
		})).filter((e) => e.changes.length > 0));
	}
	async begin() {
		await this.opts.engine.idle(), this.reindex(), this.running = !0;
		let e = this.offline;
		if (this.offline = [], this.paused) {
			this.seedOnResume = this.opts.engine.needsSeed, this.unsubscribe = this.opts.catalog.onPhotosChange(() => this.scheduleSettle());
			return;
		}
		let t = this.opts.catalog.photos();
		for (let e of t) this.lastSeen.set(e.id, e);
		for (let { photo: t, changes: n } of e) this.recordPhoto(t, n.filter(([, e, n]) => !this.holds(t.id, e) || !N(this.value(t.id, e), n)));
		await this.opts.engine.idle();
		let n = this.startup;
		this.startup = [], this.applied(n), this.opts.engine.needsSeed && await this.seed(t), this.unsubscribe = this.opts.catalog.onPhotosChange(() => this.scheduleSettle());
	}
	async seed(e) {
		for (let t of e) this.recordPhoto(t, this.metadataChanges(t, !0), !0);
		for (let t of e) await this.storeEdit(t.id, !0);
		this.opts.engine.seeded();
	}
	pause() {
		this.settleTimer && (clearTimeout(this.settleTimer), this.settleTimer = null, this.settle()), this.paused = !0;
		for (let e of this.editTimers.values()) clearTimeout(e);
		this.editTimers.clear();
	}
	isPaused() {
		return this.paused;
	}
	async resume() {
		if (!this.paused) return;
		this.paused = !1, this.startup = [], this.editBase.clear(), this.deferred.clear(), this.reindex();
		let e = this.opts.catalog.photos();
		for (let t of e) this.lastSeen.set(t.id, t);
		if (!this.running) return;
		let t = this.restoreRoom(e);
		this.resuming = t;
		try {
			await t;
		} finally {
			this.resuming === t && (this.resuming = null);
		}
		this.notify();
	}
	async restoreRoom(e) {
		await Promise.all(e.map((e) => this.writeRemote(e))), this.seedOnResume && (this.seedOnResume = !1, await this.seed(this.opts.catalog.photos()));
		let t = e.filter((e) => this.holdsEdit(e.id));
		for (let e = 0; e < t.length; e += Ze) {
			if (e > 0 && await new Promise((e) => setTimeout(e, Qe)), this.paused || !this.running) return;
			await Promise.all(t.slice(e, e + Ze).map((e) => this.applyEdit(e.id)));
		}
	}
	holdsEdit(e) {
		return this.entitiesFor(e).some((e) => Object.keys(this.state.fields(e, "e/")).length > 0);
	}
	bagDefault(e) {
		return this.opts.catalog.bagDefault?.(e);
	}
	isComputed(e) {
		return this.opts.catalog.isComputed?.(e) === !0;
	}
	stop() {
		this.running = !1, this.unsubscribe?.(), this.settleTimer && clearTimeout(this.settleTimer);
		for (let e of this.editTimers.values()) clearTimeout(e);
	}
	subscribe(e) {
		return this.listeners.add(e), () => this.listeners.delete(e);
	}
	notify() {
		for (let e of this.listeners) e();
	}
	reindex() {
		let e = this.opts.catalog.photos();
		if (e !== this.indexedFrom) {
			this.indexedFrom = e, this.links = null, this.byKey = /* @__PURE__ */ new Map(), this.byFingerprint = /* @__PURE__ */ new Map(), this.keyOf = /* @__PURE__ */ new Map();
			for (let t of e) {
				let e = M(t);
				if (this.byKey.set(e, t.id), this.keyOf.set(t.id, e), t.copyOf) continue;
				let n = tt(t);
				this.byFingerprint.set(n, [...this.byFingerprint.get(n) ?? [], t.id]);
			}
		}
	}
	linked() {
		if (this.reindex(), this.links) return this.links;
		let e = {
			photoOf: /* @__PURE__ */ new Map(),
			entitiesOf: /* @__PURE__ */ new Map()
		};
		for (let [t, n] of this.state.fingerprints) {
			let r = this.byKey.has(t) ? void 0 : this.byFingerprint.get(n);
			r?.length === 1 && (e.photoOf.set(t, r[0]), e.entitiesOf.set(r[0], [...e.entitiesOf.get(r[0]) ?? [], t]));
		}
		return this.links = e, e;
	}
	photoIdFor(e) {
		return this.reindex(), this.byKey.get(e) ?? this.linked().photoOf.get(e);
	}
	keyFor(e) {
		return this.reindex(), this.keyOf.get(e);
	}
	entitiesFor(e) {
		let t = this.keyFor(e), n = this.linked().entitiesOf.get(e) ?? [];
		return t ? [t, ...n] : [...n];
	}
	newest(e, t) {
		let n = /* @__PURE__ */ new Map();
		for (let r of this.entitiesFor(e)) for (let [e, i] of Object.entries(this.state.fields(r, t))) {
			let t = this.state.stamp(r, e), a = n.get(e);
			(!a || T(t, a.stamp)) && n.set(e, {
				value: i,
				stamp: t
			});
		}
		return n;
	}
	photoFields(e, t) {
		let n = {};
		for (let [r, { value: i }] of this.newest(e, t)) i !== void 0 && (n[r] = i);
		return n;
	}
	photoAuthors(e, t) {
		let n = {};
		for (let [r, { stamp: i }] of this.newest(e, t)) i && (n[r] = i[1]);
		return n;
	}
	recordFor(e, t) {
		let n = [], r = {}, i = new Map(this.opts.catalog.photos().map((e) => [e.id, e]));
		for (let a of e) {
			let e = i.get(a);
			if (!e) continue;
			let o = M(e);
			n.push(...t(o, a)), r[o] = tt(e);
		}
		this.opts.engine.record(n, r);
	}
	value(e, t) {
		let n;
		for (let r of this.entitiesFor(e)) {
			if (!this.state.has(r, t)) continue;
			let e = this.state.stamp(r, t);
			(!n || T(e, n.stamp)) && (n = {
				value: this.state.value(r, t),
				stamp: e
			});
		}
		return n?.value;
	}
	holds(e, t) {
		return this.entitiesFor(e).some((e) => this.state.has(e, t));
	}
	editAuthor(e) {
		let t = this.opts.engine.memberId, n;
		for (let r of this.entitiesFor(e)) for (let e of Object.keys(this.state.fields(r, "e/"))) {
			let i = this.state.stamp(r, e);
			i && i[1] !== t && T(i, n) && (n = i);
		}
		return n?.[1];
	}
	stageOf(e) {
		let t = this.value(e, "stage");
		return Ye(t) ? t : "shot";
	}
	scheduleSettle() {
		this.running && !this.settleTimer && (this.settleTimer = setTimeout(() => {
			this.settleTimer = null, this.settle();
		}, this.opts.settleMs ?? 250));
	}
	settle() {
		if (!this.running || this.paused) return;
		let e = this.opts.catalog.photos(), t = /* @__PURE__ */ new Map();
		for (let n of e) if (this.writing.has(n.id)) {
			let e = this.lastSeen.get(n.id);
			e && t.set(n.id, e);
		} else t.set(n.id, n), this.lastSeen.get(n.id) !== n && this.recordPhoto(n, this.metadataChanges(n, !1));
		this.lastSeen = t;
	}
	metadataChanges(e, t) {
		let n = M(e), r = [], i = (i, a, o) => {
			let s = this.holds(e.id, i);
			(s || !o) && (s && (t || N(this.value(e.id, i), a)) || r.push([
				n,
				i,
				a
			]));
		};
		i("rating", e.rating, e.rating === 0), i("flag", e.flag, e.flag === "none"), i("label", e.colorLabel, e.colorLabel === "none");
		let a = new Set(e.keywords);
		for (let e of a) i(`kw/${e}`, !0, !1);
		if (!t) for (let [t, i] of Object.entries(this.photoFields(e.id, "kw/"))) i === !0 && !a.has(t.slice(3)) && r.push([
			n,
			t,
			!1
		]);
		return r;
	}
	recordPhoto(e, t, n = !1) {
		if (t.length === 0) return;
		let r = M(e), i = t.some(([, e]) => e === "rating" || e === "flag" || e === "label");
		!n && i && this.opts.autoStage() && Xe(this.value(e.id, "stage")) < Xe("culled") && t.push([
			r,
			"stage",
			"culled"
		]), this.opts.engine.record(t, { [r]: tt(e) }, { quiet: n });
	}
	async recordEdit(e) {
		return await this.resuming, this.storeEdit(e, !1);
	}
	async storeEdit(e, t) {
		if (this.paused) return;
		let n = this.opts.catalog.photos().find((t) => t.id === e);
		if (!n) return;
		let r = this.editBase.get(e), i = await this.opts.catalog.getEditState(e);
		if (this.editBase.get(e) !== r) return this.storeEdit(e, t);
		let a = i?.stack[i.currentIndex];
		if (!a || r && a.timestamp === r.timestamp && a.label === r.label) return;
		let o = M(n), s = this.photoFields(e, "e/");
		if (t && Object.keys(s).length) return;
		let c = this.baseFor(e, s, i);
		if (this.editBase.set(e, a), !c && this.opts.catalog.editedAt && this.opts.catalog.editedAt(e) === void 0) return;
		let l = [], u = !1, d = !!c && c === r, f = (e, t, n, r) => {
			it(t) && (nt(t).length > 204800 ? u = !0 : c && N(n, t) || !d && r !== void 0 && N(r, t) || l.push([
				o,
				e,
				t
			]));
		}, p = new Map(c ? Object.entries(c.params) : []);
		for (let [e, t] of Object.entries(a.params)) f(`e/p/${e}`, t, p.get(e), s[`e/p/${e}`]);
		let m = a.paramBag ?? {}, h = (e, t) => e && t in e ? e[t] : this.bagDefault(t), g = (e) => s[`e/b/${e}`] ?? this.bagDefault(e);
		for (let [e, t] of Object.entries(m)) this.isComputed(e) || f(`e/b/${e}`, t, h(c?.paramBag, e), g(e));
		let _ = c ? Object.keys(c.paramBag ?? {}) : Object.keys(s).filter((e) => e.startsWith("e/b/")).map((e) => e.slice(4));
		for (let e of _) {
			if (e in m || this.isComputed(e)) continue;
			let t = d ? h(c?.paramBag, e) : s[`e/b/${e}`];
			t != null && !N(t, this.bagDefault(e)) && l.push([
				o,
				`e/b/${e}`,
				null
			]);
		}
		u ? this.oversized.add(e) : this.oversized.delete(e), l.length !== 0 && (!t && this.opts.autoStage() && Xe(this.value(e, "stage")) < Xe("edited") && l.push([
			o,
			"stage",
			"edited"
		]), this.opts.engine.record(l, { [o]: tt(n) }, { quiet: t }));
	}
	baseFor(e, t, n) {
		if (Object.keys(t).some((e) => e.startsWith("e/p/"))) return this.editBase.get(e) ?? n.stack[n.currentIndex - 1];
	}
	markExported(e) {
		let t = this.opts.catalog.photos().find((t) => t.id === e);
		if (!t || !this.opts.autoStage()) return;
		let n = M(t);
		this.value(e, "stage") !== "exported" && this.opts.engine.record([[
			n,
			"stage",
			"exported"
		]], { [n]: tt(t) });
	}
	setStage(e, t) {
		for (let n of e) {
			let e = this.opts.catalog.photos().find((e) => e.id === n);
			if (!e) continue;
			let r = M(e);
			this.opts.engine.record([[
				r,
				"stage",
				t
			]], { [r]: tt(e) });
		}
	}
	applied(e, t = !1) {
		if (!this.running) {
			this.startup.push(...e);
			return;
		}
		if (this.links = null, this.paused) {
			this.notify();
			return;
		}
		let n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Set(), a = !1;
		for (let o of e) {
			if (!o.entity.startsWith("p:")) continue;
			let e = this.photoIdFor(o.entity);
			e && (o.field.startsWith("e/") ? t || r.add(e) : et(o.field) ? (n.add(e), i.add(o.by)) : a = !0);
		}
		let o = new Map(this.opts.catalog.photos().map((e) => [e.id, e])), s = [...n].flatMap((e) => o.get(e) ?? []);
		s.length && this.writeBatch(s, [...i]);
		for (let e of r) this.scheduleEdit(e);
		(n.size || r.size || a) && this.notify();
	}
	writeBatch(e, t) {
		let n = () => Promise.all(e.map((e) => this.writeRemote(e))), r = this.opts.catalog.groupUndo, i = this.opts.undoLabel?.(t) ?? "changes from the team";
		return r ? r.call(this.opts.catalog, i, n) : n();
	}
	async writeRemote(e) {
		this.writing.set(e.id, (this.writing.get(e.id) ?? 0) + 1);
		try {
			await this.writeValues(e);
		} finally {
			let t = (this.writing.get(e.id) ?? 1) - 1;
			t > 0 ? this.writing.set(e.id, t) : this.writing.delete(e.id), this.scheduleSettle();
		}
	}
	async writeValues(e) {
		let t = this.opts.catalog, n = this.value(e.id, "rating");
		Je(n) && n !== e.rating && await t.setRating(e.id, n);
		let r = this.value(e.id, "flag");
		Ke(r) && r !== e.flag && await t.setFlag(e.id, r);
		let i = this.value(e.id, "label");
		qe(i) && i !== e.colorLabel && await t.setColorLabel(e.id, i);
		let a = new Set(e.keywords);
		for (let [n, r] of Object.entries(this.photoFields(e.id, "kw/"))) {
			let i = n.slice(3);
			r === !0 && !a.has(i) && await t.addKeyword(e.id, i), r === !1 && a.has(i) && await t.removeKeyword(e.id, i);
		}
	}
	scheduleEdit(e, t = 0) {
		this.editTimers.has(e) || this.paused || this.editTimers.set(e, setTimeout(() => {
			this.editTimers.delete(e), this.opts.catalog.editingPhotoId() === e ? this.holdEdit(e) : this.applyEdit(e);
		}, (this.opts.settleMs ?? 250) + t));
	}
	async holdEdit(e) {
		let t = await this.mergedEdit(e);
		if (t) {
			if (t.unchanged) {
				if (t.current && this.editBase.set(e, t.current), !this.deferred.delete(e)) return;
			} else this.deferred.add(e);
			this.notify();
		}
	}
	async mergedEdit(e) {
		if (this.entitiesFor(e).length === 0) return;
		let t = await this.opts.catalog.getEditState(e), n = t?.stack[t.currentIndex], r = n ?? await this.opts.catalog.getLook(e), i = new Map(Object.entries(r.params)), a = { ...r.paramBag ?? {} }, o = (e) => e in a ? a[e] : this.bagDefault(e), s = {}, c = [];
		for (let [t, { value: n, stamp: r }] of this.newest(e, "e/")) {
			if (n === void 0) continue;
			let e = t.slice(4);
			if (t.startsWith("e/p/")) {
				if (N(i.get(e), n)) continue;
				s[e] = n;
			} else if (t.startsWith("e/b/")) {
				if (this.isComputed(e) || (n === null ? !(e in a) : N(o(e), n))) continue;
				let t = n !== null || !N(a[e], this.bagDefault(e));
				if (n === null ? delete a[e] : a[e] = n, !t) continue;
			} else continue;
			r && c.push(r);
		}
		let l = this.opts.engine.memberId, u = [...new Set(c.sort((e, t) => T(e, t) ? -1 : +!!T(t, e)).map((e) => e[1]))].filter((e) => e !== l);
		return {
			edit: t,
			current: n,
			look: r,
			params: {
				...r.params,
				...s
			},
			paramBag: a,
			authors: u,
			unchanged: c.length === 0
		};
	}
	async applyEdit(e) {
		this.deferred.delete(e);
		let t = await this.mergedEdit(e);
		if (!t) return;
		let { edit: n, current: r, look: i, params: a, paramBag: o, authors: s } = t;
		if (t.unchanged) {
			r && this.editBase.set(e, r), this.notify();
			return;
		}
		let c = (this.opts.now ?? Date.now)(), l = {
			timestamp: c,
			label: this.opts.stepLabel(s),
			params: a,
			paramBag: o
		}, u = n ? n.stack.slice(0, n.currentIndex + 1) : [], d = [...u.length ? u : [{
			timestamp: c,
			label: $e,
			params: i.params,
			paramBag: i.paramBag ?? {}
		}], l];
		this.editBase.set(e, l), await this.opts.catalog.putEditState({
			photoId: e,
			stack: d,
			currentIndex: d.length - 1
		}), this.notify();
	}
	flushDeferred() {
		let e = this.opts.catalog.editingPhotoId();
		for (let t of [...this.deferred]) t !== e && this.applyEdit(t);
	}
}, ot = 400, st = 3, ct = 24, lt = 120;
function ut([e, t, n]) {
	return t.startsWith("e/") ? [
		e,
		t,
		null
	] : t.startsWith("n/") ? [
		e,
		t,
		n === null || typeof n == "boolean" ? n : !0
	] : typeof n == "string" ? [
		e,
		t,
		n.slice(0, lt)
	] : [
		e,
		t,
		typeof n == "object" && n ? null : n
	];
}
var dt = (e) => Array.isArray(e) && e.length === 3 && typeof e[0] == "string" && typeof e[1] == "string";
function ft(e) {
	return typeof e == "object" && !!e && "by" in e && "seq" in e && "at" in e && "ch" in e && "phrases" in e && "photos" in e && "keys" in e && typeof e.by == "string" && typeof e.seq == "number" && typeof e.at == "number" && typeof e.phrases == "number" && typeof e.photos == "number" && Array.isArray(e.keys) && e.keys.length <= ct && e.keys.every((e) => typeof e == "string") && Array.isArray(e.ch) && e.ch.length <= 4 && e.ch.every(dt);
}
var pt = /* @__PURE__ */ new Set([
	"rating",
	"flag",
	"label",
	"stage",
	"assignee"
]);
function mt([e, t, n]) {
	return e.startsWith("c:branch.") ? t === "deleted" ? `${e}|deleted` : e : e.startsWith("c:") ? `c|${t}|${JSON.stringify(n)}` : pt.has(t) ? t : t.startsWith("e/") ? "e" : /^n\/[0-9a-f]{8}$/.test(t) ? n === null ? "n-" : "n+" : t.includes("/r/") ? "nr" : `${t}|${JSON.stringify(n)}`;
}
function ht(e) {
	let t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set();
	for (let i of e.ch) {
		i[0].startsWith("p:") && n.add(i[0]);
		let e = mt(i);
		r.add(e);
		let a = t.get(e), o = ut(i);
		a && pt.has(o[1]) && JSON.stringify(a[2]) !== JSON.stringify(o[2]) ? t.set(e, [
			a[0],
			a[1],
			null
		]) : !a && t.size <= st && t.set(e, o);
	}
	return {
		by: e.by,
		seq: e.seq,
		at: e.at[0],
		ch: [...t.values()],
		phrases: r.size,
		photos: n.size,
		keys: n.size <= ct ? [...n] : []
	};
}
var gt = 3e4;
function _t(e) {
	if (e.ch.length !== e.phrases || e.photos === 0) return null;
	let t = /* @__PURE__ */ new Map();
	for (let n of e.ch) {
		if (!n[0].startsWith("p:")) return null;
		t.set(mt(n), n);
	}
	return t;
}
function vt(e) {
	let t = e.keys.length === e.photos ? _t(e) : null;
	return t ? [...t.keys()].filter((e) => e !== "stage").sort().join("|") : "";
}
function yt(e) {
	let t = e.map((e) => _t(e) ?? /* @__PURE__ */ new Map()), n = [];
	for (let e of t[0].keys()) {
		let r = t.map((t) => t.get(e)), i = r[0];
		if (!i) continue;
		let a = r.every((e) => e && JSON.stringify(e[2]) === JSON.stringify(i[2]));
		(e !== "stage" || a) && n.push(a ? i : [
			i[0],
			i[1],
			null
		]);
	}
	let r = [...new Set(e.flatMap((e) => e.keys))];
	return {
		...e[0],
		ch: n,
		phrases: n.length,
		photos: r.length,
		keys: r.length <= ct ? r : []
	};
}
function bt(e) {
	let t = [], n = [], r = /* @__PURE__ */ new Set(), i = () => {
		n.length && t.push(n.length === 1 ? n[0] : yt(n)), n = [], r = /* @__PURE__ */ new Set();
	};
	for (let t of e) {
		let e = n[n.length - 1], a = vt(t);
		e && a !== "" && a === vt(n[0]) && t.by === e.by && e.at - t.at <= gt && !t.keys.some((e) => r.has(e)) || i(), n.push(t);
		for (let e of t.keys) r.add(e);
	}
	return i(), t;
}
var xt = (e, t) => t.at - e.at || t.seq - e.seq || (e.by < t.by ? 1 : -1), St = class e {
	entries = [];
	ids = /* @__PURE__ */ new Set();
	max;
	constructor(e = ot) {
		this.max = e;
	}
	add(e) {
		if (e.quiet) return;
		let t = `${e.by}/${e.seq}`;
		this.ids.has(t) || (this.ids.add(t), this.take(ht(e)));
	}
	take(e) {
		this.entries.push(e), this.entries.sort(xt);
		for (let e of this.entries.splice(this.max)) this.ids.delete(`${e.by}/${e.seq}`);
	}
	list() {
		return this.entries;
	}
	toJSON() {
		return this.entries;
	}
	static fromJSON(t) {
		let n = new e();
		if (!Array.isArray(t)) return n;
		for (let e of t.filter(ft)) {
			let t = `${e.by}/${e.seq}`;
			n.ids.has(t) || (n.ids.add(t), n.take(e));
		}
		return n;
	}
}, Ct = (e) => e.replace(/^p:/, "").replace(/#copy:.*$/, "").split("/").pop() ?? "", wt = {
	shot: "Shot",
	culled: "Culled",
	edited: "Edited",
	exported: "Exported"
}, Tt = {
	red: "red",
	yellow: "yellow",
	green: "green",
	blue: "blue",
	purple: "purple"
};
function Et(e, t) {
	return a(e === "rating" ? t ? "rated them" : "rated it" : e === "flag" ? t ? "flagged them" : "flagged it" : e === "label" ? t ? "labelled them" : "labelled it" : e === "stage" ? t ? "changed their stages" : "changed its stage" : t ? "changed who they're sent to" : "changed who it's sent to");
}
function Dt(e, t, n) {
	let [r, i, o] = e, s = (e) => o === e;
	if (r.startsWith("c:branch.")) {
		let e = { name: t.branchName(r) ?? a("a branch") };
		return i === "name" ? a("shared the branch “{name}”", e) : i === "head" ? a("updated the branch “{name}”", e) : i === "deleted" && s(!0) ? a("stopped sharing the branch “{name}”", e) : null;
	}
	if (r.startsWith("c:")) return i === "name" ? a("named a team collection “{name}”", { name: String(o) }) : i === "deleted" && s(!0) ? a("deleted a team collection") : null;
	if (pt.has(i) && o === null) return Et(i, n);
	if (i === "rating") return o === 0 ? a(n ? "cleared their ratings" : "cleared its rating") : a(n ? "rated them ★{stars}" : "rated it ★{stars}", { stars: String(o) });
	if (i === "flag") return s("pick") ? a(n ? "picked them" : "picked it") : s("reject") ? a(n ? "rejected them" : "rejected it") : a(n ? "unflagged them" : "unflagged it");
	if (i === "label") {
		if (s("none")) return a(n ? "cleared their labels" : "cleared its label");
		let e = String(o), t = { label: Object.hasOwn(Tt, e) ? a(Tt[e]) : e };
		return a(n ? "labelled them {label}" : "labelled it {label}", t);
	}
	if (i.startsWith("kw/")) {
		let e = { keyword: i.slice(3) };
		return s(!0) ? a("added “{keyword}”", e) : a("removed “{keyword}”", e);
	}
	if (i === "stage") {
		let e = wt[String(o)], t = { stage: e ? a(e) : String(o) };
		return a(n ? "moved them to {stage}" : "moved it to {stage}", t);
	}
	if (i === "assignee") {
		if (o === "") return a(n ? "took them off everyone's list" : "took it off everyone's list");
		if (o === t.me) return a(n ? "sent them to you" : "sent it to you");
		let e = { name: t.nameOf(String(o)) };
		return a(n ? "sent them to {name}" : "sent it to {name}", e);
	}
	if (i.startsWith("e/")) return a(n ? "changed their edits" : "changed its edit");
	if (i.startsWith("col/")) {
		let e = { name: t.collectionName(i.slice(4)) ?? a("a team collection") };
		return s(!0) ? a(n ? "added them to {name}" : "added it to {name}", e) : a(n ? "took them out of {name}" : "took it out of {name}", e);
	}
	return /^n\/[0-9a-f]{8}$/.test(i) ? a(o === null ? "deleted a note" : "left a note") : i.includes("/r/") ? a("replied to a note") : i.endsWith("/done") ? s(!0) ? a("resolved a note") : a("reopened a note") : null;
}
function Ot(e) {
	return e.length > 1 ? `${e.slice(0, -1).join(", ")} and ${e[e.length - 1]}` : e[0] ?? "";
}
function kt(e, t) {
	return t === 0 ? a("Caught up with what {names} changed while you were away.", { names: s(e) }) : a("Caught up: {names} changed {count} photos while you were away.", {
		names: s(e),
		count: t
	});
}
function At(e, t) {
	let n = [];
	for (let r of e.ch) {
		let i = Dt(r, t, e.photos > 1);
		i && !n.includes(i) && n.push(i);
	}
	let r = Math.max(e.phrases, n.length) - st, i = (e) => e.length ? e.reduce((e, t) => a("{earlier}, {later}", {
		earlier: e,
		later: t
	})) : "", o = r > 0 ? a("{phrases} and {count} more", {
		phrases: i(n.slice(0, st)),
		count: r
	}) : i(n);
	return {
		who: e.by === t.me ? a("You") : t.nameOf(e.by),
		what: o,
		where: e.photos === 1 && e.keys[0] ? Ct(e.keys[0]) : e.photos > 1 ? a("{count} photos", { count: e.photos }) : "",
		photos: e.keys
	};
}
//#endregion
//#region src/sync/assign.ts
var jt = [
	"culling",
	"editing",
	"export"
], Mt = {
	culling: "shot",
	editing: "culled",
	export: "edited"
}, Nt = (e) => jt.some((t) => t === e), Pt = /^[0-9a-f]{16}$/;
function Ft(e, t, n, r = "shot") {
	let i = [[
		e,
		"assignee",
		t
	]];
	return n && Xe(r) < Xe(Mt[n]) && i.push([
		e,
		"stage",
		Mt[n]
	]), i;
}
var It = (e) => typeof e == "string" && Pt.test(e) ? e : "", Lt = 2e3, Rt = "[0-9a-f]{8}", zt = /^[0-9a-f]{16}$/, Bt = RegExp(`^n/(${Rt})$`), Vt = RegExp(`^n/(${Rt})/r/(${Rt})$`), Ht = RegExp(`^n/(${Rt})/done$`), Ut = () => [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join(""), Wt = (e) => Math.min(Math.max(e, 0), 1);
function Gt(e) {
	let t = e.trim().slice(0, Lt);
	if (!t) throw Error("A note needs some words");
	return t;
}
var Kt = (e) => typeof e == "object" && !!e && !Array.isArray(e), qt = (e) => typeof e == "number" && Number.isFinite(e);
function Jt(e, t) {
	if (!Kt(e) || typeof e.text != "string" || typeof e.by != "string" || !qt(e.at) || !zt.test(e.by) || t !== void 0 && t !== e.by) return null;
	let n = e.text.trim().slice(0, Lt);
	return n ? {
		text: n,
		by: e.by,
		at: e.at
	} : null;
}
function Yt(e, t = () => void 0) {
	let n = /* @__PURE__ */ new Map();
	for (let [r, i] of Object.entries(e)) {
		let e = Bt.exec(r)?.[1], a = e ? Jt(i, t(r)) : null;
		e && a && Kt(i) && qt(i.x) && qt(i.y) && n.set(e, {
			id: e,
			x: Wt(i.x),
			y: Wt(i.y),
			...a,
			done: !1,
			replies: []
		});
	}
	for (let [r, i] of Object.entries(e)) {
		let e = Vt.exec(r), a = e ? n.get(e[1]) : void 0, o = a ? Jt(i, t(r)) : null;
		e && a && o && a.replies.push({
			id: e[2],
			...o
		});
		let s = Ht.exec(r), c = s ? n.get(s[1]) : void 0;
		c && (c.done = i === !0);
		let l = c?.done ? t(r) : void 0;
		c && l && (c.resolvedBy = l);
	}
	let r = (e, t) => e.at - t.at || (e.id < t.id ? -1 : 1);
	for (let e of n.values()) e.replies.sort(r);
	return [...n.values()].sort(r);
}
function Xt(e, t, n, r) {
	let i = Ut(), a = {
		x: Wt(t.x),
		y: Wt(t.y),
		text: Gt(t.text),
		by: n,
		at: r
	};
	return {
		id: i,
		change: [
			e,
			`n/${i}`,
			a
		]
	};
}
function Zt(e, t, n, r, i) {
	return [
		e,
		`n/${t}/r/${Ut()}`,
		{
			text: Gt(n),
			by: r,
			at: i
		}
	];
}
var Qt = (e, t, n) => [
	e,
	`n/${t}/done`,
	n
], $t = (e, t) => [
	[
		e,
		`n/${t.id}`,
		null
	],
	...t.replies.map((n) => [
		e,
		`n/${t.id}/r/${n.id}`,
		null
	]),
	[
		e,
		`n/${t.id}/done`,
		null
	]
], en = {
	unavailable: "The project history isn't available in this window.",
	"not-open": "The project history isn't available in this window.",
	"no-project": "Open the shoot's folder first.",
	"not-initialized": "This project has no history yet: start one first.",
	"read-only-folder": "This project's folder is read-only, so its history can't be changed here.",
	"read-only-open": "This project is open read-only, so its history can't be changed here.",
	"main-window-only": "Only the main window changes the project history.",
	"author-needed": "Give your name first, at the top of this panel: the history records who saved each snapshot.",
	"not-found": "That branch or snapshot isn't in this project's history any more.",
	"name-taken": "There's already a branch with that name.",
	moved: "The history changed while that ran: try again.",
	"too-new": "That history was made by a newer Safelight.",
	"too-large": "That's too big to carry.",
	damaged: "What arrived couldn't be read: ask for it again.",
	cancelled: "Stopped."
}, tn = (e) => Object.prototype.hasOwnProperty.call(en, e);
function nn(e) {
	return !(e instanceof Error) || !("code" in e) || typeof e.code != "string" ? null : tn(e.code) ? e.code : null;
}
function rn(e) {
	let t = nn(e), n = t ? en[t] : void 0;
	return n ? a(n) : e instanceof Error ? e.message : String(e);
}
var P = {
	notFound: "That branch isn't in their history any more.",
	tooLarge: "That branch is too big to send this way.",
	noHistory: "Their project has no history open now.",
	failed: "They couldn't send that branch.",
	busy: "They're sending other branches: try again in a moment.",
	notShared: "That branch isn't shared."
}, an = (e) => Object.values(P).includes(e);
function on(e) {
	let t = nn(e);
	return t === "not-found" ? P.notFound : t === "too-large" ? P.tooLarge : t === "not-initialized" || t === "no-project" ? P.noHistory : P.failed;
}
var sn = (e) => an(e) ? a(e) : e;
function cn(e) {
	let t = e === !1 ? void 0 : en[e];
	return t ? a(t) : "";
}
//#endregion
//#region src/git/packs.ts
var ln = 24576, un = /^[0-9a-f]{40}$/;
function* dn(e, t) {
	let n = Math.max(1, Math.ceil(t.bytes.length / ln));
	for (let r = 0; r < n; r++) {
		let i = l(t.bytes.subarray(r * ln, (r + 1) * ln));
		yield {
			t: "pack",
			x: e,
			i: r,
			n,
			head: t.head,
			ref: t.ref,
			d: i
		};
	}
}
function fn(e) {
	if (typeof e != "object" || !e || Array.isArray(e) || e.t !== "pack") return null;
	let { x: t, i: n, n: r, head: i, ref: a, d: o } = e;
	return typeof t != "string" || !t || t.length > 64 || typeof i != "string" || !un.test(i) || typeof a != "string" || a.length > 256 || typeof o != "string" || typeof r != "number" || !Number.isInteger(r) || r < 1 || r > 2731 || typeof n != "number" || !Number.isInteger(n) || n < 0 || n >= r ? null : {
		t: "pack",
		x: t,
		i: n,
		n: r,
		head: i,
		ref: a,
		d: o
	};
}
var pn = class {
	partial = /* @__PURE__ */ new Map();
	finished = /* @__PURE__ */ new Set();
	take(e, t) {
		let n = fn(e), r = n ? u(n.d) : null;
		if (!n || !r) return null;
		let i = `${t}/${n.x}`;
		if (this.finished.has(i)) return null;
		if (r.length > 24576) return this.partial.delete(i), this.finished.add(i), null;
		let a = this.partial.get(i) ?? {
			n: n.n,
			head: n.head,
			ref: n.ref,
			parts: /* @__PURE__ */ new Map(),
			bytes: 0
		};
		if (a.n !== n.n || a.head !== n.head || a.parts.has(n.i)) return null;
		if (a.bytes + r.length > 67108864) return this.partial.delete(i), this.finished.add(i), null;
		if (a.parts.set(n.i, r), a.bytes += r.length, this.partial.set(i, a), a.parts.size < a.n) return null;
		this.partial.delete(i), this.finished.add(i);
		let o = [...a.parts.values()].reduce((e, t) => e + t.length, 0), s = new Uint8Array(o), c = 0;
		for (let e = 0; e < a.n; e++) {
			let t = a.parts.get(e) ?? /* @__PURE__ */ new Uint8Array();
			s.set(t, c), c += t.length;
		}
		return {
			transfer: n.x,
			pack: {
				bytes: s,
				head: a.head,
				ref: a.ref
			}
		};
	}
	drop(e, t) {
		this.partial.delete(`${e}/${t}`), this.finished.add(`${e}/${t}`);
	}
	held() {
		return this.partial.size;
	}
}, mn = "c:branch.", hn = /^c:branch\.([0-9a-f]{8})$/, gn = /^[0-9a-f]{40}$/, _n = /^[0-9a-f]{16}$/, vn = 64, yn = 2, bn = "try/", xn = "c:room", Sn = "main", Cn = 6e5, wn = 3e5, Tn = 500, En = 1e3, Dn = 3e3, On = (e) => [...crypto.getRandomValues(new Uint8Array(e))].map((e) => e.toString(16).padStart(2, "0")).join(""), kn = (e) => typeof e == "object" && !!e && !Array.isArray(e);
function An(e, t) {
	return e.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || t;
}
var jn = class {
	opts;
	status = null;
	branch = null;
	local = [];
	have = /* @__PURE__ */ new Set();
	reached = /* @__PURE__ */ new Set();
	reachedFrom = null;
	asks = /* @__PURE__ */ new Map();
	fetches = /* @__PURE__ */ new Map();
	fetching = /* @__PURE__ */ new Map();
	assembler = new pn();
	serving = /* @__PURE__ */ new Map();
	halted = /* @__PURE__ */ new Set();
	paused = !1;
	pausedBy = null;
	followed = "";
	founded = null;
	switchedTo = null;
	writingBack = null;
	retry = null;
	headPoll = null;
	working = "";
	problem = "";
	work = Promise.resolve();
	offs = [];
	stopped = !1;
	constructor(e) {
		this.opts = e;
	}
	async prepare() {
		let e = this.opts.git;
		this.offs.push(e.onWillWriteBack((e) => this.willWriteBack(e)), e.onDidWriteBack(() => this.didWriteBack()));
		let t = await e.head().catch(() => null);
		t?.initialized && (this.branch = t.branch, this.opts.founding && (this.founded = await this.makersTrunk(t.branch)), t.branch !== this.trunk() && this.pauseFirst("launch"));
	}
	trunk() {
		let e = this.opts.trunk.get();
		if (e) return e;
		let t = this.opts.engine.state.value(xn, "trunk");
		return typeof t == "string" && t && t.length <= 200 ? (this.opts.trunk.set(t), t) : Sn;
	}
	async makersTrunk(e) {
		return (await this.opts.git.branches.list().catch(() => [])).some((e) => e.name === Sn) || !e || e.startsWith(bn) ? null : (this.opts.trunk.set(e), e);
	}
	async start() {
		this.founded && this.opts.engine.state.value(xn, "trunk") !== this.founded && this.opts.engine.record([[
			xn,
			"trunk",
			this.founded
		]]), this.offs.push(this.opts.git.onChange(() => void this.queueRefresh()), this.opts.engine.subscribe(() => {
			this.followed && this.trunk() !== this.followed && this.queueRefresh();
		})), this.headPoll = setInterval(() => void this.checkHead(), this.opts.headPollMs ?? Dn), await this.queueRefresh();
	}
	stop() {
		this.stopped = !0;
		for (let e of this.offs.splice(0)) e();
		for (let e of [this.writingBack, this.retry]) e && clearTimeout(e);
		this.headPoll && clearInterval(this.headPoll);
		for (let e of this.asks.values()) e.reject(Error(a("Left the room")));
		this.asks.clear();
	}
	async idle() {
		for (;;) {
			let e = this.work;
			if (await e, await Promise.all(this.serving.values()), this.work === e && this.serving.size === 0) return;
		}
	}
	notify() {
		this.stopped || this.opts.onChange();
	}
	queueRefresh() {
		return this.work = this.work.then(() => this.refresh()).catch((e) => {
			this.problem = rn(e), this.notify();
		}), this.work;
	}
	get me() {
		return this.opts.engine.memberId;
	}
	willWriteBack(e) {
		let t = this.trunk();
		this.writingBack && clearTimeout(this.writingBack), this.writingBack = setTimeout(() => {
			this.writingBack = null, this.queueRefresh();
		}, wn), e.kind === "switch" && (this.switchedTo = e.ref ?? null), (e.kind === "switch" || this.branch !== t) && this.pauseFirst("here");
	}
	didWriteBack() {
		return this.writingBack && clearTimeout(this.writingBack), this.writingBack = null, this.queueRefresh();
	}
	async refresh() {
		if (this.stopped) return;
		let e = this.opts.git, t = await e.status(), n = t.branch !== this.branch;
		if (this.status = t, this.branch = t.branch, !t.available || !t.initialized) {
			this.local = [], this.notify();
			return;
		}
		this.local = (await e.branches.list()).map((e) => ({
			name: e.name,
			head: e.head
		}));
		for (let e of this.local) this.have.add(e.head);
		let r = this.trunk();
		if (t.head !== this.reachedFrom) {
			let n = t.head;
			this.reached = new Set(n ? (await e.log({
				ref: n,
				limit: En
			}).catch(() => [])).map((e) => e.oid) : []), this.reachedFrom = n;
		}
		this.advertiseHeads();
		for (let e of this.roomBranches()) !this.have.has(e.head) && await this.hasCommit(e.head) && this.have.add(e.head);
		let i = t.branch !== r, a = r === this.followed ? this.writingBack || this.working || t.branch === this.switchedTo ? "here" : "elsewhere" : "launch";
		this.followed = r, n && (this.switchedTo = null), i ? ((n || a === "launch") && this.paused && (this.pausedBy = a), this.pauseFirst(a)) : this.paused && !this.writingBack && !this.working && (t.busy ? this.retryRefresh() : (this.paused = !1, this.pausedBy = null, await this.opts.resume())), this.notify();
	}
	async checkHead() {
		if (this.stopped || this.writingBack || this.working) return;
		let e = await this.opts.git.head().catch(() => null);
		e && !this.stopped && (e.initialized !== !!this.status?.initialized || e.initialized && e.branch !== this.branch) && this.queueRefresh();
	}
	retryRefresh() {
		this.retry || this.stopped || (this.retry = setTimeout(() => {
			this.retry = null, this.queueRefresh();
		}, Tn));
	}
	advertiseHeads() {
		let e = this.opts.engine.state, t = [];
		for (let n of e.entityKeys(mn)) {
			if (!this.writtenBy(n, ["name", "owner"], this.me) || e.value(n, "owner") !== this.me || e.value(n, "deleted") === !0 && this.writtenBy(n, ["deleted"], this.me)) continue;
			let r = this.local.find((t) => t.name === e.value(n, "name"));
			r && (e.value(n, "head") !== r.head || !this.writtenBy(n, ["head"], this.me)) && t.push([
				n,
				"head",
				r.head
			]);
		}
		t.length && this.opts.engine.record(t);
	}
	writtenBy(e, t, n) {
		return t.every((t) => this.opts.engine.state.stamp(e, t)?.[1] === n);
	}
	async hasCommit(e) {
		if (this.have.has(e)) return !0;
		try {
			return await this.opts.git.log({
				ref: e,
				limit: 1
			}), this.have.add(e), !0;
		} catch {
			return !1;
		}
	}
	roomBranches() {
		let e = this.opts.engine.state, t = [];
		for (let n of e.entityKeys(mn)) {
			let r = hn.exec(n)?.[1], i = e.value(n, "name"), a = e.value(n, "owner"), o = e.value(n, "head");
			r && typeof a == "string" && _n.test(a) && this.writtenBy(n, [
				"name",
				"owner",
				"head"
			], a) && (e.value(n, "deleted") === !0 && this.writtenBy(n, ["deleted"], a) || typeof i == "string" && i && typeof o == "string" && gn.test(o) && t.push({
				id: r,
				entity: n,
				name: i,
				owner: a,
				head: o
			}));
		}
		return t.sort((e, t) => e.name.localeCompare(t.name));
	}
	view() {
		let e = this.status, t = this.trunk(), n = new Set(this.roomBranches().filter((e) => e.owner === this.me).map((e) => e.name));
		return {
			available: !!e?.available,
			initialized: !!e?.initialized,
			readOnly: e?.readOnly ?? !1,
			branch: e?.branch ?? null,
			trunk: t,
			trunkMissing: !!e?.initialized && this.local.length > 0 && !this.local.some((e) => e.name === t),
			paused: this.paused,
			pausedBy: this.paused ? this.pausedBy : null,
			working: this.working,
			local: this.local.map((e) => ({
				name: e.name,
				shared: n.has(e.name)
			})),
			shared: this.roomBranches().map((t) => ({
				id: t.id,
				name: t.name,
				owner: t.owner,
				ownerName: this.opts.engine.nameOf(t.owner),
				head: t.head,
				mine: t.owner === this.me,
				unsaved: t.owner === this.me && e?.branch === t.name ? this.unsaved(e) : 0,
				have: t.owner === this.me || this.have.has(t.head),
				merged: t.owner !== this.me && this.reached.has(t.head),
				state: this.fetching.get(t.id)?.state ?? "idle",
				problem: this.fetching.get(t.id)?.problem ?? ""
			})),
			problem: this.problem
		};
	}
	async startHistory() {
		await this.run(a("Starting the project history"), () => this.opts.git.init());
	}
	async followCurrent() {
		this.branch && (this.opts.trunk.set(this.branch), await this.queueRefresh());
	}
	unsaved(e) {
		return e.changedPhotos + +!!e.changedOther.length;
	}
	async saveIfCurrent(e, t) {
		let n = await this.opts.git.status(), r = n.branch === e ? this.unsaved(n) : 0;
		return r && await this.opts.git.commit(t), r;
	}
	async share(e) {
		let t = await this.saveIfCurrent(e, `Share ${e}`);
		await this.queueRefresh();
		let n = this.local.find((t) => t.name === e);
		if (!n) throw Error(a("There is no branch “{name}” in this project's history.", { name: e }));
		let r = this.roomBranches().find((t) => t.owner === this.me && t.name === e);
		if (r) return {
			id: r.id,
			saved: t
		};
		let i = On(4), o = `${mn}${i}`;
		return this.opts.engine.record([
			[
				o,
				"name",
				e
			],
			[
				o,
				"owner",
				this.me
			],
			[
				o,
				"head",
				n.head
			]
		]), {
			id: i,
			saved: t
		};
	}
	async update(e) {
		let t = this.roomBranches().find((t) => t.id === e && t.owner === this.me);
		if (!t) return 0;
		let n = await this.saveIfCurrent(t.name, `Update ${t.name}`);
		return await this.queueRefresh(), n;
	}
	unshare(e) {
		let t = this.roomBranches().find((t) => t.id === e);
		t?.owner === this.me && this.opts.engine.record([[
			t.entity,
			"deleted",
			!0
		]]);
	}
	fetch(e) {
		let t = this.fetches.get(e);
		if (t) return t;
		let n = this.fetchNow(e).finally(() => this.fetches.delete(e));
		return this.fetches.set(e, n), n;
	}
	async fetchNow(e) {
		let t = this.roomBranches().find((t) => t.id === e);
		if (!t) throw Error(a("That branch isn't shared any more."));
		if (t.owner === this.me || await this.hasCommit(t.head)) return t.head;
		this.fetching.set(e, {
			state: "asking",
			problem: ""
		}), this.notify();
		try {
			let n = await this.request(t.owner, t.name, e);
			return this.fetching.delete(e), this.notify(), n;
		} catch (t) {
			throw this.fetching.set(e, {
				state: "failed",
				problem: rn(t)
			}), this.notify(), t;
		}
	}
	async request(e, t, n = "") {
		let r = On(8), i = [.../* @__PURE__ */ new Set([...this.have, ...this.local.map((e) => e.head)])].slice(-64), a = this.opts.askTimeoutMs ?? Cn, o = new Promise((i, o) => {
			let s = null, c = () => {
				this.asks.delete(r) && (this.assembler.drop(e, r), this.opts.engine.sendParcel(e, [{
					t: "stop",
					x: r
				}]).catch(() => {}), o(/* @__PURE__ */ Error(`${this.opts.engine.nameOf(e)} stopped answering: they may be away. Try again once they're back.`)));
			}, l = () => {
				s && clearTimeout(s), s = setTimeout(c, a);
			}, u = (e) => (t) => {
				s && clearTimeout(s), e(t);
			};
			l(), this.asks.set(r, {
				branch: n,
				owner: e,
				name: t,
				heard: l,
				resolve: u(i),
				reject: u(o)
			});
		});
		try {
			await this.opts.engine.sendParcel(e, [{
				t: "want",
				x: r,
				ref: t,
				have: i
			}]);
		} catch (e) {
			this.asks.get(r)?.reject(e instanceof Error ? e : Error(String(e))), this.asks.delete(r);
		}
		return o;
	}
	onParcel(e, t) {
		if (!kn(e)) return;
		let n = typeof e.x == "string" ? e.x.slice(0, 64) : "";
		if (e.t === "want") return this.serveOnce(e, t, n);
		if (e.t === "stop") {
			this.halted.add(`${t}/${n}`);
			return;
		}
		if (e.t === "got") {
			this.opts.engine.forgetParcel(t, n).catch(() => {});
			return;
		}
		let r = this.asks.get(n);
		if (!r || r.owner !== t) return;
		if (e.t === "nope") {
			this.asks.delete(n), r.reject(Error(sn(typeof e.why == "string" ? e.why.slice(0, 200) : P.failed)));
			return;
		}
		r.heard(), r.branch && this.fetching.get(r.branch)?.state === "asking" && (this.fetching.set(r.branch, {
			state: "receiving",
			problem: ""
		}), this.notify());
		let i = this.assembler.take(e, t);
		i && (this.asks.delete(n), this.opts.git.objects.unpack(i.pack, { as: `${t}/${r.name}` }).then((e) => {
			this.have.add(e.head), this.opts.engine.sendParcel(t, [{
				t: "got",
				x: n
			}]).catch(() => {}), r.resolve(e.head);
		}).catch((e) => r.reject(e instanceof Error ? e : Error(String(e)))));
	}
	serveOnce(e, t, n) {
		let r = typeof e.ref == "string" ? e.ref : "", i = `${t}/${r}`;
		if (this.serving.has(i)) return;
		if (this.serving.size >= yn) {
			this.opts.engine.sendParcel(t, [{
				t: "nope",
				x: n,
				why: P.busy
			}]).catch(() => {});
			return;
		}
		let a = this.serve(r, e.have, t, n).finally(() => this.serving.delete(i));
		this.serving.set(i, a);
	}
	async serve(e, t, n, r) {
		let i = (e) => this.opts.engine.sendParcel(n, [{
			t: "nope",
			x: r,
			why: e
		}]);
		try {
			let a = this.roomBranches().some((t) => t.owner === this.me && t.name === e);
			if (!r || !a) return await i(P.notShared);
			let o = [];
			for (let e of Array.isArray(t) ? t.slice(0, vn) : []) typeof e == "string" && gn.test(e) && await this.hasCommit(e) && o.push(e);
			let s = await this.opts.git.objects.pack({
				ref: e,
				have: o
			});
			if (s.bytes.length > 67108864) return await i(P.tooLarge);
			let c = this.halted, l = `${n}/${r}`;
			function* u() {
				for (let e of dn(r, s)) {
					if (c.has(l)) return;
					yield e;
				}
			}
			await this.opts.engine.sendParcel(n, u(), r), c.delete(l);
		} catch (e) {
			await i(on(e)).catch(() => {});
		}
	}
	async run(e, t) {
		this.working = e, this.problem = "", this.notify();
		try {
			return await t();
		} catch (e) {
			throw this.problem = rn(e), e;
		} finally {
			this.working = "", await this.queueRefresh();
		}
	}
	pauseFirst(e) {
		this.paused || (this.paused = !0, this.pausedBy = e, this.opts.pause());
	}
	async tryBranch(e) {
		let t = await this.fetch(e), n = this.roomBranches().find((t) => t.id === e);
		n && await this.run(a("Opening {name}", { name: n.name }), async () => {
			this.pauseFirst("here");
			let e = this.opts.git;
			if (n.owner === this.me) {
				await e.branches.switch(n.name);
				return;
			}
			let r = `${bn}${An(this.opts.engine.nameOf(n.owner), n.owner.slice(0, 8))}/${n.name.split("/").map((e) => An(e, "branch")).join("/")}`;
			this.local.some((e) => e.name === r) || await e.branches.create(r, this.trunk()), await e.branches.switch(r), await e.checkout({ ref: t });
		});
	}
	async newBranch(e) {
		await this.run(a("Starting {name}", { name: e }), async () => {
			let t = this.opts.git, n = await t.branches.nameProblem(e);
			if (n) throw Object.assign(Error(n.message), { code: n.code });
			this.pauseFirst("here"), this.unsaved(await t.status()) && await t.commit(`Before switching to ${e}`), await t.branches.create(e, "HEAD"), await t.branches.switch(e);
		});
	}
	async save(e) {
		await this.run(a("Saving"), () => this.opts.git.commit(e || void 0));
	}
	async backToRoom() {
		let e = this.trunk();
		await this.run(a("Going back to the room"), () => this.opts.git.branches.switch(e));
	}
	async merge(e) {
		let t = await this.fetch(e), n = this.roomBranches().find((t) => t.id === e), r = n ? `Merge ${n.name} from ${this.opts.engine.nameOf(n.owner)}` : void 0;
		return this.run(n ? a("Merging {name}", { name: n.name }) : a("Merging the branch"), () => this.opts.git.merge(t, { message: r }));
	}
}, Mn = /^c:([0-9a-f]{8})$/;
function Nn(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e.entityKeys("p:")) for (let [r, i] of Object.entries(e.fields(n, "col/"))) i === !0 && t.set(r.slice(4), (t.get(r.slice(4)) ?? 0) + 1);
	let n = [];
	for (let r of e.entityKeys("c:")) {
		let i = Mn.exec(r)?.[1], a = e.value(r, "name");
		i && !Ln(e, i) && typeof a == "string" && n.push({
			id: i,
			name: a,
			count: t.get(i) ?? 0
		});
	}
	return n.sort((e, t) => e.name.localeCompare(t.name));
}
function Pn(e, t) {
	let n = [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join("");
	return e.record([[
		`c:${n}`,
		"name",
		t.trim().slice(0, 120)
	]]), n;
}
function Fn(e, t, n) {
	e.record([[
		`c:${t}`,
		"name",
		n.trim().slice(0, 120)
	]]);
}
function In(e, t) {
	e.record([[
		`c:${t}`,
		"deleted",
		!0
	]]);
}
var Ln = (e, t) => e.value(`c:${t}`, "deleted") === !0;
function Rn(e, t, n, r, i) {
	let a = n.flatMap((t) => {
		let n = e.keyFor(t);
		return n ? [[
			n,
			`col/${r}`,
			i
		]] : [];
	});
	t.record(a);
}
var zn = (e, t, n) => e.value(t, `col/${n}`) === !0, Bn = class {
	upTo = 0;
	extra = /* @__PURE__ */ new Set();
	has(e) {
		return e <= this.upTo || this.extra.has(e);
	}
	add(e) {
		if (!this.has(e)) for (this.extra.add(e); this.extra.delete(this.upTo + 1);) this.upTo++;
	}
	through(e) {
		if (!(e <= this.upTo)) {
			this.upTo = e;
			for (let t of this.extra) t <= e && this.extra.delete(t);
			for (; this.extra.delete(this.upTo + 1);) this.upTo++;
		}
	}
}, Vn = class e {
	entities = /* @__PURE__ */ new Map();
	seen = /* @__PURE__ */ new Map();
	fingerprints = /* @__PURE__ */ new Map();
	hasSeen(e, t) {
		return this.seen.get(e)?.has(t) ?? !1;
	}
	contiguous(e) {
		return this.seen.get(e)?.upTo ?? 0;
	}
	highest(e) {
		let t = this.seen.get(e);
		return t ? Math.max(t.upTo, ...t.extra) : 0;
	}
	take(e, t, n, r) {
		let i = this.entities.get(e) ?? /* @__PURE__ */ new Map();
		return T(r, i.get(t)?.s) ? (i.set(t, {
			v: n,
			s: r
		}), this.entities.set(e, i), !0) : !1;
	}
	noteFingerprints(e) {
		for (let [t, n] of Object.entries(e)) this.fingerprints.set(t, n);
	}
	apply(e) {
		if (this.hasSeen(e.by, e.seq)) return [];
		let t = this.seen.get(e.by) ?? new Bn();
		t.add(e.seq), this.seen.set(e.by, t), this.noteFingerprints(e.fp);
		let n = [];
		for (let [t, r, i] of e.ch) this.take(t, r, i, e.at) && n.push({
			entity: t,
			field: r,
			value: i,
			by: e.by
		});
		return n;
	}
	applySnapshot(e) {
		this.noteFingerprints(e.fp);
		for (let [t, n] of Object.entries(e.seen ?? {})) {
			let e = this.seen.get(t) ?? new Bn();
			e.through(n), this.seen.set(t, e);
		}
		let t = [];
		for (let [n, r, i, a] of e.regs) this.take(n, r, i, a) && t.push({
			entity: n,
			field: r,
			value: i,
			by: a[1]
		});
		return t;
	}
	seenUpTo() {
		let e = {};
		for (let [t, n] of this.seen) n.upTo > 0 && (e[t] = n.upTo);
		return e;
	}
	registers() {
		let e = [];
		for (let [t, n] of this.entities) for (let [r, i] of n) e.push([
			t,
			r,
			i.v,
			i.s
		]);
		return e;
	}
	value(e, t) {
		return this.entities.get(e)?.get(t)?.v;
	}
	stamp(e, t) {
		return this.entities.get(e)?.get(t)?.s;
	}
	has(e, t) {
		return this.entities.get(e)?.has(t) ?? !1;
	}
	fields(e, t = "") {
		let n = {};
		for (let [r, i] of this.entities.get(e) ?? []) r.startsWith(t) && (n[r] = i.v);
		return n;
	}
	entityKeys(e = "") {
		return [...this.entities.keys()].filter((t) => t.startsWith(e));
	}
	latest() {
		let e;
		for (let t of this.entities.values()) for (let n of t.values()) T(n.s, e) && (e = n.s);
		return e;
	}
	toJSON() {
		let e = {};
		for (let [t, n] of [...this.entities].sort(([e], [t]) => e < t ? -1 : +(e > t))) {
			let r = {};
			for (let [e, t] of [...n].sort(([e], [t]) => e < t ? -1 : +(e > t))) r[e] = [t.v, t.s];
			e[t] = r;
		}
		let t = {};
		for (let [e, n] of this.seen) t[e] = {
			upTo: n.upTo,
			extra: [...n.extra].sort((e, t) => e - t)
		};
		return {
			entities: e,
			seen: t,
			fp: Object.fromEntries(this.fingerprints)
		};
	}
	static fromJSON(t) {
		let n = new e();
		for (let [e, r] of Object.entries(t.entities ?? {})) {
			let t = /* @__PURE__ */ new Map();
			for (let [e, n] of Object.entries(r)) Array.isArray(n) && n.length === 2 && E(n[1]) && t.set(e, {
				v: n[0],
				s: n[1]
			});
			n.entities.set(e, t);
		}
		for (let [e, r] of Object.entries(t.seen ?? {})) {
			let t = new Bn();
			t.upTo = Number.isInteger(r.upTo) ? r.upTo : 0;
			for (let e of Array.isArray(r.extra) ? r.extra : []) Number.isInteger(e) && t.extra.add(e);
			n.seen.set(e, t);
		}
		for (let [e, r] of Object.entries(t.fp ?? {})) typeof r == "string" && n.fingerprints.set(e, r);
		return n;
	}
}, Hn = 400, Un = 12e4, Wn = 200, Gn = 2e3, Kn = 5e3, qn = 5e3, Jn = 15e3, Yn = 3e4, Xn = 1e4, Zn = 2e3, Qn = [
	1,
	1,
	0
];
function $n(e, t) {
	let n = e.split(".").map(Number);
	if (n.length < 3 || n.some((e) => !Number.isInteger(e))) return !1;
	for (let e = 0; e < t.length; e++) if (n[e] !== t[e]) return n[e] > t[e];
	return !0;
}
function er(e) {
	let t = [];
	for (let n of e) {
		let e = t.at(-1);
		e && e[0].quiet === n.quiet ? e.push(n) : t.push([n]);
	}
	return t;
}
function tr(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = JSON.stringify([n[0], n[1]]);
		t.delete(e), t.set(e, n);
	}
	return [...t.values()];
}
var nr = class {
	state = new Vn();
	opts;
	now;
	clock;
	transport = null;
	cursor = 0;
	seq = 0;
	outbox = [];
	pending = [];
	held = [];
	presence = /* @__PURE__ */ new Map();
	farewell = null;
	names = /* @__PURE__ */ new Map();
	lastChange = /* @__PURE__ */ new Map();
	own = {
		role: "",
		module: "",
		photo: "",
		editing: !1
	};
	phase = "connecting";
	detail = "";
	rejected = 0;
	work = Promise.resolve();
	publishing = null;
	timers = /* @__PURE__ */ new Set();
	flushTimer = null;
	saveTimer = null;
	presenceTimer = null;
	tickTimer = null;
	presenceTimerEvery = null;
	listeners = /* @__PURE__ */ new Set();
	stopped = !1;
	activityLog = new St();
	compactedSeq = 0;
	compactedCursor = 0;
	compacting = null;
	compactionRefused = !1;
	compactionProblem = "";
	ready = !1;
	firstJoin = !0;
	needsSeed = !0;
	catchingUp = {
		authors: /* @__PURE__ */ new Set(),
		photos: /* @__PURE__ */ new Set()
	};
	caught = null;
	constructor(e) {
		this.opts = e, this.now = e.now ?? Date.now, this.clock = new D(e.memberId, this.now);
	}
	get memberId() {
		return this.opts.memberId;
	}
	get realtime() {
		return this.transport?.realtime ?? !1;
	}
	async start() {
		let e = await this.opts.store.load(this.opts.room.roomId);
		if (this.firstJoin = !e, this.needsSeed = !e || e.unseeded === !0, e) {
			this.state = Vn.fromJSON(e.state), this.cursor = e.cursor, this.outbox = [...e.outbox], this.seq = e.seq, this.activityLog = St.fromJSON(e.activity), this.compactedSeq = e.compactedSeq ?? 0, this.compactedCursor = e.compactedCursor ?? 0;
			for (let [t, n] of Object.entries(e.names ?? {})) typeof n == "string" && this.names.set(t, n.slice(0, 80));
			for (let e of this.activityLog.list()) e.by !== this.opts.memberId && e.at > (this.lastChange.get(e.by) ?? 0) && this.lastChange.set(e.by, e.at);
		}
		this.clock = new D(this.opts.memberId, this.now, Math.max(e?.clock ?? 0, this.state.latest()?.[0] ?? 0)), this.opts.onLoaded?.();
		let t = this.opts.transport({
			get: () => this.cursor,
			set: (e) => this.setCursor(e)
		});
		this.transport = t, await t.start(this.sink()), await this.idle(), this.seq = Math.max(this.seq, this.state.highest(this.opts.memberId));
		let { authors: n, photos: r } = this.catchingUp;
		!this.firstJoin && n.size && (this.caught = {
			authors: [...n].sort(),
			photos: r.size
		}), this.ready = !0, this.tickTimer = setInterval(() => this.tick(), qn), this.presenceTimerEvery = setInterval(() => void this.sendPresence(), this.presenceEvery()), this.flush(), this.publishOutbox(), this.sendPresence(), this.notify();
	}
	async stop() {
		this.flushTimer && clearTimeout(this.flushTimer), this.flushTimer = null, this.flush(), this.stopped = !0;
		for (let e of [this.saveTimer, this.presenceTimer]) e && clearTimeout(e);
		for (let e of this.timers) clearTimeout(e);
		this.tickTimer && clearInterval(this.tickTimer), this.presenceTimerEvery && clearInterval(this.presenceTimerEvery), await this.work, this.ready && await this.sendPresence(!0), await this.transport?.stop(), await this.save();
	}
	seeded() {
		this.needsSeed = !1, this.scheduleSave();
	}
	leaveNow() {
		let e = this.transport, t = this.farewell;
		e && t && !this.stopped && (e.farewell ? e.farewell(t) : e.publishPresence(t).catch(() => {}));
	}
	presenceEvery() {
		return this.realtime ? Jn : Yn;
	}
	caughtUp() {
		return this.caught;
	}
	record(e, t = {}, { quiet: n = !1 } = {}) {
		e.length !== 0 && (this.pending.push({
			changes: e,
			fp: t,
			quiet: n
		}), !this.flushTimer && (this.flushTimer = setTimeout(() => {
			this.flushTimer = null, this.flush();
		}, this.opts.flushMs ?? 100)));
	}
	setPresence(e) {
		let t = e.role === this.own.role && e.module === this.own.module && e.photo === this.own.photo && e.editing === this.own.editing;
		this.own = e, !(t || !this.ready || this.presenceTimer) && (this.presenceTimer = setTimeout(() => {
			this.presenceTimer = null, this.sendPresence();
		}, 150));
	}
	async idle() {
		for (;;) {
			let e = this.work;
			if (await e, this.flushTimer && (clearTimeout(this.flushTimer), this.flushTimer = null, this.flush()), this.publishing && await this.publishing, this.work === e && !this.flushTimer && !this.publishing) return;
		}
	}
	subscribe(e) {
		return this.listeners.add(e), () => this.listeners.delete(e);
	}
	activity() {
		return this.activityLog.list();
	}
	nameOf(e) {
		return e === this.opts.memberId ? this.opts.name() : this.presence.get(e)?.presence.name || this.names.get(e) || "Someone";
	}
	async sendParcel(e, t, n) {
		let r = this.transport;
		if (!r?.sendParcel) throw Error(a("This room's connection can't carry that to one teammate."));
		let { room: i, memberId: o } = this.opts;
		async function* s() {
			for (let n of t) yield await S(i, {
				v: 1,
				kind: "parcel",
				by: o,
				to: e,
				body: n
			});
		}
		await r.sendParcel(e, s(), n);
	}
	async forgetParcel(e, t) {
		await this.transport?.forgetParcel?.(e, t);
	}
	compact() {
		return this.compacting ??= this.compactNow().finally(() => this.compacting = null), this.compacting;
	}
	async compactNow() {
		let e = this.transport;
		if (!e?.compact || !this.ready || this.stopped || (await this.idle(), this.held.length)) return !1;
		let t = this.cursor, n = this.opts.memberId, r = e.compaction === "own";
		if (r && !this.everyoneHasOwnLog()) return !1;
		let i = r ? this.state.registers().filter((e) => e[3][1] === n) : this.state.registers(), a = r ? { [n]: this.seq } : {
			...this.state.seenUpTo(),
			[n]: this.seq
		}, o = await this.snapshotEntries(i, a);
		try {
			await e.compact(o, t);
		} catch (e) {
			return this.compactionRefused = !0, this.compactionProblem = e instanceof Error ? e.message : String(e), this.notify(), !1;
		}
		return this.compactionProblem = "", this.compactedSeq = this.seq, this.compactedCursor = Math.max(this.cursor, t), this.scheduleSave(), !0;
	}
	async snapshotEntries(e, t) {
		let n = Object.fromEntries(this.state.fingerprints), r = [[]], i = 0;
		for (let t of e) {
			let e = JSON.stringify(t).length, n = r[r.length - 1];
			n.length && (n.length >= Hn || i + e > Un) ? (r.push([t]), i = e) : (n.push(t), i += e);
		}
		let a = [];
		for (let [e, i] of r.entries()) {
			let o = new Set(i.map((e) => e[0])), s = {
				v: 1,
				kind: "state",
				by: this.opts.memberId,
				regs: i,
				fp: Object.fromEntries(Object.entries(n).filter(([e]) => o.has(e))),
				...e === r.length - 1 ? { seen: t } : {}
			};
			a.push(await S(this.opts.room, s));
		}
		return a;
	}
	everyoneHasOwnLog() {
		let e = this.opts.memberId, t = /* @__PURE__ */ new Set([
			...this.presence.keys(),
			...this.names.keys(),
			...Object.keys(this.state.seenUpTo())
		]);
		t.delete(e);
		for (let n of t) {
			let t = this.presence.get(n)?.presence;
			if (!t || !$n(t.app, Qn) || (t.seen?.[e] ?? 0) < this.seq) return !1;
		}
		return !0;
	}
	compactionDue() {
		let e = this.opts.compactEvery ?? Zn, t = this.transport;
		if (e <= 0 || this.compactionRefused || !t?.compact || !this.ready || this.compacting) return !1;
		let n = t.compaction === "own", r = n ? this.seq - this.compactedSeq : this.cursor - this.compactedCursor;
		if (r < e) return !1;
		let i = n ? this.state.registers().filter((e) => e[3][1] === this.opts.memberId).length : this.state.registers().length;
		return r >= 2 * Math.ceil(i / Hn);
	}
	view() {
		let e = this.now(), t = this.realtime ? 9e4 : 24e4, n = this.transport?.links?.() ?? {}, r = this.transport?.kind === "relay" ? "relay" : "folder", i = /* @__PURE__ */ new Set([
			...this.presence.keys(),
			...this.names.keys(),
			...Object.keys(n)
		]);
		i.delete(this.opts.memberId);
		let a = [...i].map((i) => {
			let a = this.presence.get(i), o = a?.presence;
			return {
				id: i,
				name: o?.name || this.names.get(i) || "Someone",
				role: o?.role ?? "",
				module: o?.module ?? "",
				photo: o?.photo ?? "",
				editing: o?.editing ?? !1,
				seenAt: o?.wall ?? null,
				fresh: !!a && !a.presence.left && Math.abs(e - a.presence.wall) <= t && e - a.receivedAt <= 2 * (a.presence.every ?? Yn) + Xn,
				lastChangeAt: this.lastChange.get(i) ?? null,
				link: n[i]?.state === "open" ? "direct" : r,
				connecting: n[i]?.state === "connecting",
				directFailed: n[i]?.state === "failed",
				rttMs: n[i]?.state === "open" ? n[i].rttMs : null
			};
		});
		a.sort((e, t) => Number(t.fresh) - Number(e.fresh) || e.name.localeCompare(t.name));
		let o = /* @__PURE__ */ new Map();
		for (let t of this.held) o.set(t.by, Math.max(o.get(t.by) ?? 0, t.at[0] - e));
		return {
			ready: this.ready,
			kind: this.transport?.kind ?? "",
			realtime: this.realtime,
			phase: this.phase,
			detail: this.detail,
			members: a,
			unsent: this.outbox.length + this.pending.length,
			rejected: this.rejected,
			held: [...o].map(([e, t]) => ({
				by: e,
				name: this.names.get(e) || "Someone",
				aheadMs: t
			})),
			compaction: this.compactionProblem
		};
	}
	tick() {
		this.ready && !this.stopped && this.sealFarewell(), this.compactionDue() && this.compact(), this.held.length !== 0 && this.enqueue(async () => {
			let e = this.held.filter((e) => !this.clock.tooFarAhead(e.at));
			if (e.length === 0) return;
			this.held = this.held.filter((t) => !e.includes(t));
			let t = [], n = [];
			for (let r of e) {
				let e = this.applyOp(r);
				t.push(...e), r.quiet || n.push(...e);
			}
			this.afterApplied(t, !1, n);
		});
	}
	notify() {
		for (let e of this.listeners) e();
	}
	enqueue(e) {
		this.work = this.work.then(e).catch((e) => {
			this.detail = e instanceof Error ? e.message : String(e);
		});
	}
	setCursor(e) {
		this.cursor = e, this.scheduleSave();
	}
	sink() {
		return {
			entries: (e) => this.enqueue(() => this.take(e)),
			presence: (e, t) => this.enqueue(() => this.takePresence(e, t)),
			status: (e) => {
				this.phase = e.phase, this.detail = e.detail ?? "", e.phase === "live" && this.ready && this.publishOutbox(), this.notify();
			},
			reset: () => this.enqueue(() => this.republish()),
			linksChanged: () => this.notify(),
			parcel: (e) => this.enqueue(() => this.takeParcels(e))
		};
	}
	async takeParcels(e) {
		for (let t of e) {
			let e = he(await C(this.opts.room, t.data));
			!e || e.kind !== "parcel" || t.origin !== void 0 && e.by !== t.origin ? this.rejected++ : e.to === this.opts.memberId && this.opts.onParcel?.(e.body, e.by);
		}
		this.notify();
	}
	applyOp(e) {
		this.clock.observe(e.at), e.name && this.names.set(e.by, e.name);
		let t = this.state.apply(e);
		return this.activityLog.add(e), e.by !== this.opts.memberId && !e.quiet && this.lastChange.set(e.by, this.now()), t;
	}
	afterApplied(e, t = !1, n = e) {
		if (!this.ready && !t) for (let e of n) e.by !== this.opts.memberId && (this.catchingUp.authors.add(e.by), e.entity.startsWith("p:") && this.catchingUp.photos.add(e.entity));
		e.length && this.opts.onApplied?.(e, t), this.scheduleSave(), this.notify();
	}
	async take(e) {
		let t = [], n = [];
		for (let r of e) {
			let e = he(await C(this.opts.room, r.data));
			if (!e || r.origin !== void 0 && e.by !== r.origin) this.rejected++;
			else if (e.kind === "ops") {
				if (this.state.hasSeen(e.by, e.seq)) continue;
				if (this.clock.tooFarAhead(e.at)) {
					this.held.some((t) => t.by === e.by && t.seq === e.seq) || this.held.push(e), e.name && this.names.set(e.by, e.name);
					continue;
				}
				let r = this.applyOp(e);
				t.push(...r), e.quiet || n.push(...r);
			} else if (e.kind === "state") {
				for (let t of e.regs) this.clock.observe(t[3]);
				let r = this.state.applySnapshot(e);
				t.push(...r), n.push(...r), e.seen && Object.keys(e.seen).length && (this.compactedCursor = Math.max(this.compactedCursor, this.cursor));
			} else e.kind === "parcel" ? this.rejected++ : e.by !== this.opts.memberId && (this.presence.set(e.by, {
				presence: e,
				receivedAt: this.now()
			}), e.name && this.names.set(e.by, e.name));
		}
		this.afterApplied(t, !1, n);
	}
	async takePresence(e, t) {
		let n = he(await C(this.opts.room, e));
		!n || n.kind !== "presence" || t !== void 0 && n.by !== t ? (this.rejected++, this.notify()) : n.by !== this.opts.memberId && (this.presence.set(n.by, {
			presence: n,
			receivedAt: this.now()
		}), n.name && this.names.set(n.by, n.name), this.notify());
	}
	flush() {
		if (!this.ready || this.stopped || this.pending.length === 0) return;
		let e = this.pending;
		this.pending = [], this.enqueue(async () => {
			let t = [];
			for (let n of er(e)) t.push(...await this.sealRun(n));
			this.afterApplied(t, !0), this.publishOutbox();
		});
	}
	async sealRun(e) {
		let t = tr(e.flatMap((e) => e.changes)), n = Object.assign({}, ...e.map((e) => e.fp)), r = e[0]?.quiet ?? !1, i = [];
		for (let e = 0; e < t.length; e += Hn) {
			let a = t.slice(e, e + Hn), o = new Set(a.map((e) => e[0])), s = {
				v: 1,
				kind: "ops",
				by: this.opts.memberId,
				name: this.opts.name(),
				seq: ++this.seq,
				at: this.clock.next(),
				ch: a,
				fp: Object.fromEntries(Object.entries(n).filter(([e]) => o.has(e))),
				...r ? { quiet: !0 } : {}
			};
			i.push(...this.state.apply(s)), this.activityLog.add(s), this.outbox.push(await S(this.opts.room, s));
		}
		return i;
	}
	async republish() {
		this.state.registers().length !== 0 && (this.outbox.push(...await this.snapshotEntries(this.state.registers(), this.state.seenUpTo())), this.scheduleSave(), this.ready && this.publishOutbox());
	}
	publishOutbox() {
		if (this.publishing) return this.publishing;
		let e = this.transport;
		return !e || this.outbox.length === 0 || this.stopped ? Promise.resolve() : (this.publishing = (async () => {
			try {
				for (; this.outbox.length && !this.stopped;) {
					let t = this.outbox.slice(0, Wn);
					await e.publish(t), this.outbox.splice(0, t.length), this.scheduleSave();
				}
			} catch (e) {
				this.detail = e instanceof Error ? e.message : String(e), this.later(() => void this.publishOutbox(), Kn);
			} finally {
				this.publishing = null, this.notify();
			}
		})(), this.publishing);
	}
	announce() {
		return this.sendPresence();
	}
	presenceNow(e) {
		return {
			v: 1,
			kind: "presence",
			by: this.opts.memberId,
			name: this.opts.name(),
			role: this.own.role,
			module: this.own.module,
			photo: this.own.photo,
			editing: this.own.editing,
			wall: this.now(),
			app: this.opts.appVersion ?? "",
			seen: this.state.seenUpTo(),
			every: this.presenceEvery(),
			...e ? { left: !0 } : {}
		};
	}
	async sealFarewell() {
		this.farewell = await S(this.opts.room, this.presenceNow(!0));
	}
	async sendPresence(e = !1) {
		if (!(!this.transport || this.stopped && !e)) try {
			await this.transport.publishPresence(await S(this.opts.room, this.presenceNow(e))), e || await this.sealFarewell();
		} catch {}
	}
	later(e, t) {
		if (this.stopped) return;
		let n = setTimeout(() => {
			this.timers.delete(n), e();
		}, t);
		this.timers.add(n);
	}
	scheduleSave() {
		this.saveTimer || this.stopped || (this.saveTimer = setTimeout(() => {
			this.saveTimer = null, this.save();
		}, Gn));
	}
	async save() {
		let e = {
			state: this.state.toJSON(),
			cursor: this.cursor,
			outbox: this.outbox,
			seq: this.seq,
			clock: this.clock.lastAt,
			activity: this.activityLog.toJSON(),
			compactedSeq: this.compactedSeq,
			compactedCursor: this.compactedCursor,
			names: Object.fromEntries(this.names),
			...this.needsSeed ? { unseeded: !0 } : {}
		};
		await this.opts.store.save(this.opts.room.roomId, e);
	}
}, rr = /^[0-9a-f]{16}$/, ir = /^ops-(\d{6})(.*)\.log$/, ar = /^h1 (\d+)$/, or = /^snap-(\d{6})(.*)\.log$/, sr = "h1 end", cr = "parcels", lr = /^([0-9a-f]{16})-(\d+)-([0-9a-f]{8,32})\.log$/, ur = 36e5, dr = 6e4, fr = [".studio-collab", "studio-collab"], pr = 3e4, mr = "presence.log", hr = "signal.log", gr = (e) => `ops-${String(e).padStart(6, "0")}.log`, _r = (e) => `snap-${String(e).padStart(6, "0")}.log`, vr = (e) => /^[.~]/.test(e) || /\.tmp$/i.test(e);
function yr(e) {
	let t = vr(e) ? null : ir.exec(e);
	return t ? Number(t[1]) : null;
}
function br(e) {
	let t = vr(e) ? null : or.exec(e);
	return t ? Number(t[1]) : null;
}
function xr(e) {
	let t = e.lastIndexOf("\n");
	return t === -1 ? {
		lines: [],
		length: 0
	} : {
		lines: e.slice(0, t).split("\n").map((e) => e.replace(/\r$/, "")),
		length: t + 1
	};
}
var Sr = class {
	kind = "folder";
	realtime = !1;
	compaction = "own";
	opts;
	sink = null;
	members = null;
	membersLookedAt = -Infinity;
	own = null;
	lastWords = null;
	progress = /* @__PURE__ */ new Map();
	segment = 1;
	segmentText = "";
	segmentLines = 0;
	segmentEntries = 0;
	snapshot = 0;
	sweptAt = -Infinity;
	writes = Promise.resolve();
	signals = [];
	timer = null;
	polling = null;
	stopped = !1;
	constructor(e) {
		this.opts = {
			...e,
			pollMs: e.pollMs ?? 1500,
			maxSegmentLines: e.maxSegmentLines ?? 1e3,
			maxSegmentBytes: e.maxSegmentBytes ?? 262144,
			now: e.now ?? Date.now
		};
	}
	async start(e) {
		this.sink = e, this.stopped = !1, e.status({ phase: "connecting" });
		try {
			await this.openOwn();
		} catch (t) {
			e.status({
				phase: "problem",
				detail: t instanceof Error ? t.message : String(t)
			});
		}
		await this.poll(), this.schedule();
	}
	async stop() {
		this.stopped = !0, this.timer && clearTimeout(this.timer), this.timer = null, await this.writes;
	}
	publish(e) {
		let t = this.writes.then(() => this.append(e));
		return this.writes = t.catch(() => {}), t;
	}
	publishPresence(e) {
		let t = this.writes.then(async () => {
			await (await this.ownFolder()).writeText(mr, `${this.lastWords ?? e}\n`);
		});
		return this.writes = t.catch(() => {}), t;
	}
	farewell(e) {
		this.lastWords = e, this.own?.writeText(mr, `${e}\n`).catch(() => {});
	}
	publishSignal(e) {
		this.signals = [...this.signals, e].slice(-8);
		let t = `${this.signals.join("\n")}\n`, n = this.writes.then(async () => (await this.ownFolder()).writeText(hr, t));
		return this.writes = n.catch(() => {}), n;
	}
	sendParcel(e, t, n) {
		let r = this.writes.then(async () => {
			let r = await this.parcelsFolder(), i = n && /^[0-9a-f]{8,32}$/.test(n) ? n : [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join("");
			async function* a() {
				for await (let e of t) yield e;
				yield sr;
			}
			await r.writeLines(`${e}-${this.opts.now()}-${i}.log`, a());
		});
		return this.writes = r.catch(() => {}), r;
	}
	forgetParcel(e, t) {
		let n = this.writes.then(async () => {
			let n = await this.parcelsFolder();
			for (let r of await n.list()) {
				let i = lr.exec(r.name);
				r.kind === "file" && i?.[1] === e && i[3] === t && await n.remove(r.name);
			}
		});
		return this.writes = n.catch(() => {}), n;
	}
	async parcelsFolder() {
		let e = await (await this.ownFolder()).folder(cr, !0);
		if (!e) throw Error(a("Couldn't make this computer's parcels folder in the room"));
		return e;
	}
	async sweepParcels() {
		let e = this.opts.now();
		if (e - this.sweptAt < dr || (this.sweptAt = e, !(await (await this.ownFolder()).list()).some((e) => e.name === cr && e.kind === "directory"))) return;
		let t = await this.parcelsFolder();
		for (let n of await t.list()) {
			let r = lr.exec(n.name)?.[2];
			n.kind === "file" && r && e - Number(r) > ur && await t.remove(n.name);
		}
	}
	compact(e) {
		let t = this.writes.then(async () => {
			let t = await this.ownFolder(), n = this.snapshot + 1;
			if (await t.writeText(_r(n), `${e.map((e) => `${e}\n`).join("")}${sr}\n`), this.snapshot = n, this.segmentEntries > 0) {
				let e = this.segmentLines;
				this.segment++, this.segmentText = `h1 ${e}\n`, this.segmentLines = 1, this.segmentEntries = 0, await t.writeText(gr(this.segment), this.segmentText);
			}
			for (let e of await t.list()) {
				if (e.kind !== "file") continue;
				let r = yr(e.name), i = br(e.name);
				(r !== null && r < this.segment || i !== null && i < n) && await t.remove(e.name);
			}
		});
		return this.writes = t.catch(() => {}), t;
	}
	poll() {
		return this.polling ||= this.readAll().finally(() => this.polling = null), this.polling;
	}
	schedule() {
		this.stopped || this.opts.pollMs <= 0 || (this.timer = setTimeout(() => {
			this.poll().finally(() => this.schedule());
		}, this.opts.pollMs));
	}
	async membersUnder(e, t) {
		return await (await (await this.opts.root.folder(e, t))?.folder(this.opts.roomId, t))?.folder("members", t) ?? null;
	}
	async ownTop() {
		let [e, t] = fr, n = !1;
		for (let e of fr) {
			let r = await this.membersUnder(e, !1);
			if (r) {
				if (await r.folder(this.opts.memberId, !1)) return e;
				e === t && (n = !0);
			}
		}
		return n ? t : e;
	}
	async membersFolders() {
		let e = this.opts.now(), t = this.members?.length === fr.length;
		if (this.members && (t || e - this.membersLookedAt < pr)) return this.members;
		this.membersLookedAt = e, await this.ownFolder();
		let n = [];
		for (let e of fr) {
			let t = await this.membersUnder(e, !1);
			t && n.push({
				top: e,
				folder: t
			});
		}
		return this.members = n, n;
	}
	async ownFolder() {
		if (this.own) return this.own;
		let e = await this.membersUnder(await this.ownTop(), !0);
		if (!e) throw Error(a("Couldn't make the room's folder"));
		let t = await e.folder(this.opts.memberId, !0);
		if (!t) throw Error(a("Couldn't make this computer's folder in the room"));
		return this.own = t, t;
	}
	async openOwn() {
		let e = await this.ownFolder(), t = (await e.list()).filter((e) => e.kind === "file"), n = t.map((e) => ir.exec(e.name)?.[2] === "" ? yr(e.name) : null).filter((e) => e !== null), r = t.map((e) => or.exec(e.name)?.[2] === "" ? br(e.name) : null).filter((e) => e !== null);
		this.snapshot = Math.max(0, ...r), this.segment = n.length ? Math.max(...n) : 1;
		let { lines: i } = xr(await e.readText(gr(this.segment)) ?? "");
		this.segmentText = i.length ? `${i.join("\n")}\n` : "", this.segmentLines = i.length, this.segmentEntries = i.filter((e) => !ar.test(e)).length;
	}
	async append(e) {
		if (e.length === 0) return;
		let t = await this.ownFolder();
		for (let n of e) {
			if (this.segmentEntries >= this.opts.maxSegmentLines || this.segmentEntries > 0 && this.segmentText.length + n.length + 1 > this.opts.maxSegmentBytes) {
				await t.writeText(gr(this.segment), this.segmentText);
				let e = this.segmentLines;
				this.segment++, this.segmentText = `h1 ${e}\n`, this.segmentLines = 1, this.segmentEntries = 0;
			}
			this.segmentText += `${n}\n`, this.segmentLines++, this.segmentEntries++;
		}
		await t.writeText(gr(this.segment), this.segmentText);
	}
	async readAll() {
		let e = this.sink;
		if (e) try {
			await this.sweepParcels();
			for (let { top: t, folder: n } of await this.membersFolders()) for (let r of await n.list()) {
				if (r.kind !== "directory" || !rr.test(r.name)) continue;
				let i = await n.folder(r.name, !1);
				i && await this.readMember(r.name, i, e, `${t}/${r.name}`);
			}
			this.stopped || e.status({ phase: "live" });
		} catch (t) {
			this.members = null, this.own = null, e.status({
				phase: "problem",
				detail: t instanceof Error ? t.message : String(t)
			});
		}
	}
	async readMember(e, t, n, r) {
		let i = this.progress.get(r) ?? {
			files: /* @__PURE__ */ new Map(),
			closedAt: /* @__PURE__ */ new Map(),
			presence: null,
			signals: /* @__PURE__ */ new Set(),
			parcels: /* @__PURE__ */ new Map()
		};
		this.progress.set(r, i);
		let a = await t.list(), o = xr(await t.readText(mr) ?? "").lines.at(-1) ?? null;
		if (o && o !== i.presence && (i.presence = o, n.presence(o, e)), n.signal && e !== this.opts.memberId) {
			let r = xr(await t.readText(hr) ?? "").lines.filter(Boolean);
			for (let t of r) i.signals.has(t) || n.signal(t, e);
			i.signals = new Set(r);
		}
		n.parcel && e !== this.opts.memberId && a.some((e) => e.name === cr && e.kind === "directory") && await this.readParcels(e, t, i, n);
		let s = a.filter((e) => e.kind === "file"), c = s.map((e) => ({
			name: e.name,
			generation: br(e.name)
		})), l = Math.max(0, ...c.map((e) => e.generation ?? 0));
		for (let r of c) {
			if (r.generation !== l) continue;
			let a = i.files.get(r.name) ?? {
				lines: 0,
				length: 0,
				done: !1
			};
			if (i.files.set(r.name, a), a.done) continue;
			let o = await t.readText(r.name);
			if (o === null) continue;
			let { lines: s, length: c } = xr(o), u = s.slice(a.lines).filter((e) => e && !e.startsWith("h1 ")).map((t) => ({
				data: t,
				origin: e
			}));
			a.done = s.includes(sr), a.lines = s.length, a.length = c, u.length && n.entries(u);
		}
		let u = s.map((e) => ({
			name: e.name,
			segment: yr(e.name)
		})).filter((e) => e.segment !== null).sort((e, t) => e.segment - t.segment || (e.name < t.name ? -1 : 1));
		for (let r of u) {
			let a = i.files.get(r.name) ?? {
				lines: 0,
				length: 0,
				done: !1
			};
			if (i.files.set(r.name, a), a.done) continue;
			let o = await t.readText(r.name);
			if (o === null) continue;
			o.length < a.length && (a.lines = 0, a.length = 0);
			let { lines: s, length: c } = xr(o), l = [];
			for (let t of s.slice(a.lines)) {
				let n = ar.exec(t);
				n ? i.closedAt.set(r.segment - 1, Number(n[1])) : t && l.push({
					data: t,
					origin: e
				});
			}
			a.lines = Math.max(a.lines, s.length), a.length = c, l.length && n.entries(l);
		}
		for (let e of u) {
			let t = i.files.get(e.name), n = i.closedAt.get(e.segment);
			t && n !== void 0 && t.lines >= n && (t.done = !0);
		}
	}
	async readParcels(e, t, n, r) {
		let i = await t.folder(cr, !1);
		if (i) for (let t of await i.list()) {
			if (t.kind !== "file" || lr.exec(t.name)?.[1] !== this.opts.memberId) continue;
			let a = n.parcels.get(t.name) ?? {
				lines: 0,
				size: -1,
				done: !1
			};
			if (a.done) continue;
			let o = await i.size(t.name);
			if (o === null || o === a.size) continue;
			let s = await i.readText(t.name);
			if (s === null) continue;
			let { lines: c } = xr(s), l = c.slice(a.lines).filter((e) => e && !e.startsWith("h1 "));
			n.parcels.set(t.name, {
				lines: Math.max(a.lines, c.length),
				size: o,
				done: c.includes(sr)
			}), l.length && r.parcel?.(l.map((t) => ({
				data: t,
				origin: e
			})));
		}
	}
}, Cr = 3e4, wr = 3e4, Tr = 4194304, Er = 500, Dr = 2, Or = 1048576, kr = 10, Ar = "The relay turned this room down: the room code doesn't match the one the room was opened with on this relay.";
function jr(e) {
	return typeof e == "object" && !!e && "seq" in e && "data" in e && typeof e.seq == "number" && typeof e.data == "string";
}
var Mr = (e) => Array.isArray(e) ? e.filter(jr) : [];
function Nr(e) {
	if (typeof e != "string") return null;
	try {
		let t = JSON.parse(e);
		return typeof t == "object" && t && "type" in t && typeof t.type == "string" ? {
			...t,
			type: t.type
		} : null;
	} catch {
		return null;
	}
}
var Pr = (e) => new Promise((t) => setTimeout(t, e));
function Fr(e) {
	let t = [], n = [], r = 0;
	for (let i of e) n.length && (r + i.length > Tr || n.length >= Er) && (t.push(n), n = [], r = 0), n.push(i), r += i.length;
	return n.length && t.push(n), t;
}
var Ir = class {
	kind = "relay";
	realtime = !0;
	compaction = "room";
	opts;
	base;
	sink = null;
	stopped = !1;
	fatal = !1;
	retry;
	socket = null;
	connected = !1;
	nextRef = 1;
	protocol = 0;
	pending = /* @__PURE__ */ new Map();
	presenceSeen = /* @__PURE__ */ new Map();
	abort = new AbortController();
	pinger = null;
	reconnectTimer = null;
	constructor(e) {
		this.opts = {
			...e,
			retryMs: e.retryMs ?? [1e3, 3e4],
			pollWaitS: e.pollWaitS ?? 25
		}, this.base = e.baseUrl.replace(/\/+$/, ""), this.retry = this.opts.retryMs[0];
	}
	roomUrl(e) {
		return `${this.base}/v1/rooms/${this.opts.roomId}/${e}`;
	}
	start(e) {
		return this.sink = e, this.stopped = !1, e.status({ phase: "connecting" }), new Promise((e) => {
			this.opts.mode === "socket" ? this.connect(e) : this.pollLoop(e);
		});
	}
	async stop() {
		this.stopped = !0, this.abort.abort(), this.pinger && clearInterval(this.pinger), this.reconnectTimer && clearTimeout(this.reconnectTimer), this.socket?.close(1e3, "Bye"), this.socket = null, this.failPending(/* @__PURE__ */ Error("Stopped"));
	}
	async publish(e) {
		for (let t of Fr(e)) await this.push(t, null);
	}
	async compact(e, t) {
		if (await this.relayProtocol() < Dr) throw Error(a("This relay can't compact its record: deploy its newer version."));
		let n = Fr(e);
		for (let [e, r] of n.entries()) await this.push(r, {
			through: t,
			last: e === n.length - 1
		});
	}
	async relayProtocol() {
		if (this.protocol || this.opts.mode === "socket") return this.protocol;
		let e = await this.opts.fetch(`${this.base}/v1/health`, { method: "GET" }), t = e.ok ? await e.json() : null;
		return this.protocol = typeof t == "object" && t && "protocol" in t && typeof t.protocol == "number" ? t.protocol : 1, this.protocol;
	}
	async sendParcel(e, t) {
		if (this.opts.mode === "poll" || !this.socket || !this.connected) throw Error(a("Passing this on through the relay needs its live connection."));
		if (this.protocol < Dr) throw Error(a("This relay can't pass that on: deploy its newer version."));
		for await (let n of t) {
			for (;;) {
				let e = this.socket;
				if (!e || !this.connected) throw Error(a("The connection to the relay closed while sending"));
				if ((e.bufferedAmount ?? 0) <= Or) break;
				await new Promise((e) => setTimeout(e, kr));
			}
			this.socket?.send(JSON.stringify({
				type: "parcel",
				to: e,
				data: n
			}));
		}
	}
	async push(e, t) {
		if (e.length !== 0) {
			if (this.opts.mode === "poll") {
				let n = await this.opts.fetch(this.roomUrl("entries"), {
					method: "POST",
					headers: this.headers(),
					body: JSON.stringify(t ? {
						entries: e,
						snapshot: t
					} : { entries: e })
				});
				if (!n.ok) throw Error(await this.problemOf(n));
			} else await this.request(t ? {
				type: "push",
				entries: e,
				snapshot: t
			} : {
				type: "push",
				entries: e
			});
		}
	}
	async request(e) {
		let t = this.socket;
		if (!t || !this.connected) throw Error(a("Not connected to the relay"));
		let n = this.nextRef++;
		await new Promise((r, i) => {
			let o = setTimeout(() => {
				this.pending.delete(n), i(Error(a("The relay didn't answer")));
			}, Cr);
			this.pending.set(n, {
				resolve: () => {
					clearTimeout(o), r();
				},
				reject: (e) => {
					clearTimeout(o), i(e);
				}
			}), t.send(JSON.stringify({
				...e,
				ref: n
			}));
		});
	}
	async publishPresence(e) {
		if (this.opts.mode === "poll") {
			let t = await this.opts.fetch(this.roomUrl("presence"), {
				method: "POST",
				headers: this.headers(),
				body: JSON.stringify({
					member: this.opts.memberId,
					data: e
				})
			});
			if (!t.ok) throw Error(await this.problemOf(t));
		} else this.socket && this.connected && this.socket.send(JSON.stringify({
			type: "presence",
			data: e
		}));
	}
	async publishSignal(e) {
		this.socket && this.connected && this.socket.send(JSON.stringify({
			type: "signal",
			data: e
		}));
	}
	headers() {
		return {
			authorization: `Bearer ${this.opts.token}`,
			"content-type": "application/json"
		};
	}
	async problemOf(e) {
		if (e.status === 401) return a(Ar);
		try {
			let t = await e.json();
			if (typeof t == "object" && t && "message" in t && typeof t.message == "string") return t.message;
		} catch {}
		return a("The relay answered {status}", { status: e.status });
	}
	deliver(e) {
		if (e.length === 0) return;
		let t = e.map((e) => ({ data: e.data }));
		this.opts.cursor.set(Math.max(this.opts.cursor.get(), ...e.map((e) => e.seq))), this.sink?.entries(t);
	}
	presence(e, t) {
		typeof e == "string" && typeof t == "string" && e !== this.opts.memberId && this.presenceSeen.get(e) !== t && (this.presenceSeen.set(e, t), this.sink?.presence(t, e));
	}
	reset() {
		this.opts.cursor.set(0), this.sink?.reset?.();
	}
	failPending(e) {
		for (let t of this.pending.values()) t.reject(e);
		this.pending.clear();
	}
	backoff() {
		let e = this.retry;
		return this.retry = Math.min(this.retry * 2, this.opts.retryMs[1]), e;
	}
	connect(e) {
		let t = this.opts.openSocket;
		if (!t) {
			this.sink?.status({
				phase: "problem",
				detail: a("Live connections aren't available")
			}), e();
			return;
		}
		let n = -1, r;
		try {
			r = t(`${this.base.replace(/^http/i, "ws")}/v1/rooms/${this.opts.roomId}/socket`);
		} catch (t) {
			this.sink?.status({
				phase: "problem",
				detail: t instanceof Error ? t.message : String(t)
			}), e();
			return;
		}
		this.socket = r;
		let i = () => {
			n >= 0 && this.opts.cursor.get() >= n && e();
		};
		r.addEventListener("open", () => {
			r.send(JSON.stringify({
				type: "hello",
				token: this.opts.token,
				after: this.opts.cursor.get(),
				member: this.opts.memberId
			}));
		}), r.addEventListener("message", (e) => {
			let t = Nr(e.data);
			if (t) {
				if (t.type === "welcome") this.connected = !0, this.retry = this.opts.retryMs[0], n = typeof t.head == "number" ? t.head : 0, this.protocol = typeof t.protocol == "number" ? t.protocol : 1, this.sink?.status({ phase: "live" }), this.pinger && clearInterval(this.pinger), this.pinger = setInterval(() => r.send(JSON.stringify({ type: "ping" })), wr), i();
				else if (t.type === "entries") this.deliver(Mr(t.entries)), i();
				else if (t.type === "reset") n = typeof t.head == "number" ? t.head : 0, this.reset(), i();
				else if (t.type === "presence") this.presence(t.member, t.data);
				else if (t.type === "signal") typeof t.data == "string" && typeof t.member == "string" && this.sink?.signal?.(t.data, t.member);
				else if (t.type === "parcel") typeof t.data == "string" && typeof t.member == "string" && this.sink?.parcel?.([{
					data: t.data,
					origin: t.member
				}]);
				else if (t.type === "ack" && typeof t.ref == "number") this.pending.get(t.ref)?.resolve(), this.pending.delete(t.ref);
				else if (t.type === "error") {
					let e = typeof t.code == "string" ? t.code : "error";
					typeof t.ref == "number" && (this.pending.get(t.ref)?.reject(Error(e)), this.pending.delete(t.ref)), e === "auth" ? (this.fatal = !0, this.sink?.status({
						phase: "problem",
						detail: a(Ar)
					})) : e === "room-full" && this.sink?.status({
						phase: "problem",
						detail: a("The relay's room is full")
					});
				}
			}
		}), r.addEventListener("close", () => {
			this.socket === r && (this.socket = null), this.connected = !1, this.pinger && clearInterval(this.pinger), this.failPending(Error(a("The connection to the relay closed"))), e(), !(this.stopped || this.fatal) && (this.sink?.status({
				phase: "offline",
				detail: a("Reconnecting to the relay")
			}), this.reconnectTimer = setTimeout(() => this.connect(() => {}), this.backoff()));
		});
	}
	async pollLoop(e) {
		let t = !0;
		for (; !this.stopped && !this.fatal;) try {
			let n = this.opts.cursor.get(), r = t ? 0 : this.opts.pollWaitS, i = await this.opts.fetch(`${this.roomUrl("entries")}?after=${n}&wait=${r}`, {
				method: "GET",
				headers: this.headers(),
				timeoutMs: (r + 15) * 1e3,
				signal: this.abort.signal
			});
			if (i.status === 401) {
				this.fatal = !0, this.sink?.status({
					phase: "problem",
					detail: a(Ar)
				});
				break;
			}
			if (!i.ok) throw Error(await this.problemOf(i));
			let o = await i.json();
			if (typeof o != "object" || !o) throw Error(a("The relay sent something unreadable"));
			if (("head" in o && typeof o.head == "number" ? o.head : 0) < n) {
				this.reset();
				continue;
			}
			if (this.deliver(Mr("entries" in o ? o.entries : [])), "presence" in o && Array.isArray(o.presence)) for (let e of o.presence) typeof e == "object" && e && "member" in e && "data" in e && this.presence(e.member, e.data);
			this.retry = this.opts.retryMs[0], this.sink?.status({ phase: "live" }), "more" in o && o.more === !0 || (t = !1, e());
		} catch (t) {
			if (this.stopped) break;
			this.sink?.status({
				phase: "offline",
				detail: t instanceof Error ? t.message : String(t)
			}), e(), await Pr(this.backoff());
		}
		e();
	}
}, Lr = [
	"hello",
	"offer",
	"answer"
], Rr = (e, t) => typeof e == "string" && e.length <= t;
function zr(e) {
	if (typeof e != "object" || !e || Array.isArray(e) || !("v" in e) || e.v !== 1 || !("kind" in e) || e.kind !== "signal") return null;
	let t = "by" in e ? e.by : void 0, n = "to" in e ? e.to : void 0, r = "type" in e ? e.type : void 0, i = "session" in e ? e.session : void 0, a = "peerSession" in e ? e.peerSession : void 0, o = "sdp" in e ? e.sdp : void 0, s = "at" in e ? e.at : void 0;
	if (!Rr(t, 64) || t === "" || !Rr(n, 64) || !Rr(i, 64) || i === "" || !Rr(a, 64) || !Rr(o, 65536) || typeof s != "number" || !Number.isFinite(s)) return null;
	let c = Lr.find((e) => e === r);
	return c ? {
		v: 1,
		kind: "signal",
		by: t,
		to: n,
		type: c,
		session: i,
		peerSession: a,
		sdp: o,
		at: s
	} : null;
}
var Br = (e, t) => S(e, t);
async function Vr(e, t, n) {
	let r = zr(await C(e, t));
	return !r || Math.abs(n - r.at) > 3e5 ? null : r;
}
async function Hr(e) {
	let t = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e));
	return [...new Uint8Array(t)].map((e) => e.toString(16).padStart(2, "0")).join("");
}
var Ur = (e, t) => Hr(`studio-collab/signal/1/${e}/${Math.floor(t / 864e5)}`), Wr = class {
	buses;
	seen = /* @__PURE__ */ new Map();
	constructor(e) {
		this.buses = e;
	}
	start(e, t) {
		let n = (e) => {
			let n = Date.now();
			for (let [e, t] of this.seen) n - t > 3e5 && this.seen.delete(e);
			this.seen.has(e) || (this.seen.set(e, n), t(e));
		};
		for (let t of this.buses) t.start(e, n);
	}
	retopic(e) {
		for (let t of this.buses) t.retopic(e);
	}
	send(e) {
		this.seen.set(e, Date.now());
		for (let t of this.buses) t.send(e);
	}
	phases() {
		return this.buses.map((e) => ({
			name: e.name,
			phase: e.phase()
		}));
	}
	stop() {
		for (let e of this.buses) e.stop();
	}
}, Gr = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }, { urls: "stun:stun.cloudflare.com:3478" }], Kr = 1048576, qr = 10;
function Jr(e) {
	if (typeof e != "string") return null;
	try {
		let t = JSON.parse(e);
		if (typeof t != "object" || !t || !("t" in t) || !("d" in t || "n" in t)) return null;
		if (t.t === "e" && "d" in t && Array.isArray(t.d) && t.d.every((e) => typeof e == "string")) return {
			t: "e",
			d: t.d
		};
		if ((t.t === "p" || t.t === "g") && "d" in t && typeof t.d == "string") return {
			t: t.t,
			d: t.d
		};
		if ((t.t === "ping" || t.t === "pong") && "n" in t && typeof t.n == "number") return {
			t: t.t,
			n: t.n
		};
	} catch {
		return null;
	}
	return null;
}
var Yr = () => [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(8))].map((e) => e.toString(16).padStart(2, "0")).join(""), Xr = class {
	opts;
	now;
	session = Yr();
	peers = /* @__PURE__ */ new Map();
	backoff = /* @__PURE__ */ new Map();
	lastDirectedHello = /* @__PURE__ */ new Map();
	helloTimer = null;
	pingTimer = null;
	work = Promise.resolve();
	stopped = !1;
	constructor(e) {
		this.opts = e, this.now = e.now ?? Date.now;
	}
	start() {
		this.stopped = !1, this.hello(""), this.helloTimer = setInterval(() => void this.hello(""), this.opts.helloEveryMs ?? 15e3), this.pingTimer = setInterval(() => this.ping(), 5e3);
	}
	stop() {
		this.stopped = !0, this.helloTimer && clearInterval(this.helloTimer), this.pingTimer && clearInterval(this.pingTimer);
		for (let e of [...this.peers.keys()]) this.drop(e);
	}
	receive(e) {
		this.work = this.work.then(() => this.handle(e)).catch(() => {});
	}
	async settled() {
		await this.work;
	}
	broadcastEntries(e) {
		this.sendAll(JSON.stringify({
			t: "e",
			d: e
		}));
	}
	broadcastPresence(e) {
		this.sendAll(JSON.stringify({
			t: "p",
			d: e
		}));
	}
	async sendParcel(e, t) {
		let n = () => {
			let t = this.peers.get(e);
			return t?.state === "open" && t.channel?.readyState === "open" ? t.channel : null;
		};
		if (!n()) return !1;
		for await (let e of t) {
			for (;;) {
				let e = n();
				if (!e) throw Error(a("The direct connection closed while sending"));
				if ((e.bufferedAmount ?? 0) <= Kr) break;
				await new Promise((e) => setTimeout(e, qr));
			}
			n()?.send(JSON.stringify({
				t: "g",
				d: e
			}));
		}
		return !0;
	}
	links() {
		let e = {};
		for (let t of this.backoff.keys()) e[t] = {
			state: "failed",
			rttMs: null
		};
		for (let [t, n] of this.peers) (n.state === "open" || !this.backoff.has(t)) && (e[t] = {
			state: n.state,
			rttMs: n.rttMs
		});
		return e;
	}
	sendAll(e) {
		for (let t of this.peers.values()) t.state === "open" && t.channel?.readyState === "open" && t.channel.send(e);
	}
	signal(e) {
		return Br(this.opts.room, {
			v: 1,
			kind: "signal",
			by: this.opts.memberId,
			session: this.session,
			at: this.now(),
			...e
		}).then((e) => this.opts.send(e));
	}
	hello(e) {
		return this.stopped ? Promise.resolve() : this.signal({
			to: e,
			type: "hello",
			peerSession: "",
			sdp: ""
		});
	}
	async handle(e) {
		if (this.stopped) return;
		let t = await Vr(this.opts.room, e, this.now());
		if (!(!t || t.by === this.opts.memberId || t.to && t.to !== this.opts.memberId)) {
			if (t.type === "hello") return this.onHello(t);
			if (t.type === "offer" && t.peerSession === this.session) return this.onOffer(t);
			if (t.type === "answer" && t.peerSession === this.session) return this.onAnswer(t);
		}
	}
	async onHello(e) {
		let t = this.peers.get(e.by);
		if (t && t.theirSession === e.session) return;
		t && this.drop(e.by);
		let n = this.backoff.get(e.by);
		if (n && this.now() < n.until) return;
		if (this.opts.memberId < e.by) return this.offer(e.by, e.session);
		let r = this.lastDirectedHello.get(e.by) ?? 0;
		this.now() - r < 3e3 || (this.lastDirectedHello.set(e.by, this.now()), await this.hello(e.by));
	}
	newPeer(e, t) {
		let n = this.opts.createPeer({ iceServers: this.opts.iceServers }), r = {
			member: e,
			theirSession: t,
			pc: n,
			channel: null,
			state: "connecting",
			rttMs: null,
			timer: null
		};
		return this.peers.set(e, r), r.timer = setTimeout(() => {
			this.peers.get(e) === r && r.state !== "open" && this.fail(e);
		}, this.opts.connectMs ?? 2e4), n.on("connectionstatechange", () => {
			this.peers.get(e) === r && n.connectionState === "failed" && this.fail(e);
		}), this.opts.onChange?.(), r;
	}
	wire(e, t) {
		e.channel = t;
		let n = () => {
			this.peers.get(e.member) === e && (e.state = "open", e.timer && clearTimeout(e.timer), this.backoff.delete(e.member), this.ping(), this.opts.onChange?.());
		};
		t.readyState === "open" ? n() : t.on("open", n), t.on("close", () => {
			this.peers.get(e.member) === e && (this.drop(e.member), this.opts.onChange?.());
		}), t.onMessage((n) => {
			let r = Jr(n);
			r && (r.t === "e" ? this.opts.onEntries(r.d, e.member) : r.t === "p" ? this.opts.onPresence(r.d, e.member) : r.t === "g" ? this.opts.onParcel?.(r.d, e.member) : r.t === "ping" ? t.send(JSON.stringify({
				t: "pong",
				n: r.n
			})) : (e.rttMs = Math.max(0, Math.round(this.now() - r.n)), this.opts.onChange?.()));
		});
	}
	ping() {
		this.sendAll(JSON.stringify({
			t: "ping",
			n: this.now()
		}));
	}
	async gathered(e) {
		e.iceGatheringState !== "complete" && await new Promise((t) => {
			let n = setTimeout(t, this.opts.gatherMs ?? 4e3);
			e.on("icegatheringstatechange", () => {
				e.iceGatheringState === "complete" && (clearTimeout(n), t());
			});
		});
	}
	async offer(e, t) {
		let n = this.newPeer(e, t);
		this.wire(n, n.pc.createDataChannel("studio-collab", { ordered: !0 })), await n.pc.setLocalDescription(await n.pc.createOffer()), await this.gathered(n.pc);
		let r = n.pc.localDescription?.sdp;
		this.peers.get(e) === n && r && await this.signal({
			to: e,
			type: "offer",
			peerSession: t,
			sdp: r
		});
	}
	async onOffer(e) {
		this.peers.has(e.by) && this.drop(e.by);
		let t = this.newPeer(e.by, e.session);
		t.pc.onChannel((e) => this.wire(t, e)), await t.pc.setRemoteDescription({
			type: "offer",
			sdp: e.sdp
		}), await t.pc.setLocalDescription(await t.pc.createAnswer()), await this.gathered(t.pc);
		let n = t.pc.localDescription?.sdp;
		this.peers.get(e.by) === t && n && await this.signal({
			to: e.by,
			type: "answer",
			peerSession: e.session,
			sdp: n
		});
	}
	async onAnswer(e) {
		let t = this.peers.get(e.by);
		t && t.theirSession === e.session && t.state !== "open" && await t.pc.setRemoteDescription({
			type: "answer",
			sdp: e.sdp
		});
	}
	fail(e) {
		this.drop(e);
		let t = Math.min((this.backoff.get(e)?.waitMs ?? 15e3) * 2, 3e5);
		this.backoff.set(e, {
			until: this.now() + t,
			waitMs: t
		}), this.opts.onChange?.();
	}
	drop(e) {
		let t = this.peers.get(e);
		if (t) {
			this.peers.delete(e), t.timer && clearTimeout(t.timer);
			try {
				t.channel?.close(), t.pc.close();
			} catch {}
		}
	}
}, Zr = class {
	durable;
	name;
	receive = null;
	constructor(e) {
		this.durable = e, this.name = e.kind;
	}
	start(e, t) {
		this.receive = t;
	}
	retopic() {}
	send(e) {
		this.durable.publishSignal?.(e).catch(() => {});
	}
	phase() {
		return this.durable.publishSignal ? "live" : "offline";
	}
	stop() {}
}, Qr = 36e5, $r = class {
	kind;
	realtime = !0;
	compaction;
	opts;
	mesh = null;
	mux = null;
	topicTimer = null;
	constructor(e) {
		this.opts = e, this.kind = e.durable.kind, this.compaction = e.durable.compaction;
	}
	async start(e) {
		let { room: t, memberId: n, durable: r } = this.opts, i = this.opts.now ?? Date.now, a = new Zr(r), o = new Wr([a, ...this.opts.publicBuses]), s = new Xr({
			room: t,
			memberId: n,
			send: (e) => o.send(e),
			createPeer: this.opts.createPeer,
			iceServers: this.opts.iceServers,
			onEntries: (t, n) => e.entries(t.map((e) => ({
				data: e,
				origin: n
			}))),
			onPresence: (t, n) => e.presence(t, n),
			onParcel: (t, n) => e.parcel?.([{
				data: t,
				origin: n
			}]),
			onChange: () => e.linksChanged?.(),
			now: i,
			...this.opts.mesh
		});
		this.mesh = s, this.mux = o;
		let c = await Ur(t.roomId, i());
		o.start(c, (e) => s.receive(e)), this.topicTimer = setInterval(() => {
			Ur(t.roomId, i()).then((e) => {
				e !== c && (c = e, o.retopic(e));
			});
		}, Qr), await r.start({
			...e,
			signal: (e) => a.receive?.(e)
		}), s.start();
	}
	publish(e) {
		return this.mesh?.broadcastEntries(e), this.opts.durable.publish(e);
	}
	publishPresence(e) {
		return this.mesh?.broadcastPresence(e), this.opts.durable.publishPresence(e);
	}
	farewell(e) {
		this.mesh?.broadcastPresence(e);
		let t = this.opts.durable;
		t.farewell ? t.farewell(e) : t.publishPresence(e).catch(() => {});
	}
	async sendParcel(e, t, n) {
		if (!await this.mesh?.sendParcel(e, t)) {
			if (!this.opts.durable.sendParcel) throw Error(a("There is no way to that teammate now."));
			await this.opts.durable.sendParcel(e, t, n);
		}
	}
	async forgetParcel(e, t) {
		await this.opts.durable.forgetParcel?.(e, t);
	}
	async compact(e, t) {
		if (!this.opts.durable.compact) throw Error(a("This room's record can't be compacted."));
		await this.opts.durable.compact(e, t);
	}
	links() {
		return this.mesh?.links() ?? {};
	}
	signalling() {
		return this.mux?.phases() ?? [];
	}
	async stop() {
		this.topicTimer && clearInterval(this.topicTimer), this.mesh?.stop(), this.mux?.stop(), await this.opts.durable.stop();
	}
}, ei = typeof globalThis == "object" && "crypto" in globalThis ? globalThis.crypto : void 0;
//#endregion
//#region node_modules/@noble/hashes/esm/utils.js
function ti(e) {
	return e instanceof Uint8Array || ArrayBuffer.isView(e) && e.constructor.name === "Uint8Array";
}
function ni(e) {
	if (!Number.isSafeInteger(e) || e < 0) throw Error("positive integer expected, got " + e);
}
function ri(e, ...t) {
	if (!ti(e)) throw Error("Uint8Array expected");
	if (t.length > 0 && !t.includes(e.length)) throw Error("Uint8Array expected of length " + t + ", got length=" + e.length);
}
function ii(e) {
	if (typeof e != "function" || typeof e.create != "function") throw Error("Hash should be wrapped by utils.createHasher");
	ni(e.outputLen), ni(e.blockLen);
}
function ai(e, t = !0) {
	if (e.destroyed) throw Error("Hash instance has been destroyed");
	if (t && e.finished) throw Error("Hash#digest() has already been called");
}
function oi(e, t) {
	ri(e);
	let n = t.outputLen;
	if (e.length < n) throw Error("digestInto() expects output buffer of length at least " + n);
}
function si(...e) {
	for (let t = 0; t < e.length; t++) e[t].fill(0);
}
function ci(e) {
	return new DataView(e.buffer, e.byteOffset, e.byteLength);
}
function F(e, t) {
	return e << 32 - t | e >>> t;
}
var li = typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", ui = /* @__PURE__ */ Array.from({ length: 256 }, (e, t) => t.toString(16).padStart(2, "0"));
function di(e) {
	if (ri(e), li) return e.toHex();
	let t = "";
	for (let n = 0; n < e.length; n++) t += ui[e[n]];
	return t;
}
var I = {
	_0: 48,
	_9: 57,
	A: 65,
	F: 70,
	a: 97,
	f: 102
};
function fi(e) {
	if (e >= I._0 && e <= I._9) return e - I._0;
	if (e >= I.A && e <= I.F) return e - (I.A - 10);
	if (e >= I.a && e <= I.f) return e - (I.a - 10);
}
function pi(e) {
	if (typeof e != "string") throw Error("hex string expected, got " + typeof e);
	if (li) return Uint8Array.fromHex(e);
	let t = e.length, n = t / 2;
	if (t % 2) throw Error("hex string expected, got unpadded hex of length " + t);
	let r = new Uint8Array(n);
	for (let t = 0, i = 0; t < n; t++, i += 2) {
		let n = fi(e.charCodeAt(i)), a = fi(e.charCodeAt(i + 1));
		if (n === void 0 || a === void 0) {
			let t = e[i] + e[i + 1];
			throw Error("hex string expected, got non-hex character \"" + t + "\" at index " + i);
		}
		r[t] = n * 16 + a;
	}
	return r;
}
function mi(e) {
	if (typeof e != "string") throw Error("string expected");
	return new Uint8Array(new TextEncoder().encode(e));
}
function hi(e) {
	return typeof e == "string" && (e = mi(e)), ri(e), e;
}
function L(...e) {
	let t = 0;
	for (let n = 0; n < e.length; n++) {
		let r = e[n];
		ri(r), t += r.length;
	}
	let n = new Uint8Array(t);
	for (let t = 0, r = 0; t < e.length; t++) {
		let i = e[t];
		n.set(i, r), r += i.length;
	}
	return n;
}
var gi = class {};
function _i(e) {
	let t = (t) => e().update(hi(t)).digest(), n = e();
	return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.create = () => e(), t;
}
function vi(e = 32) {
	if (ei && typeof ei.getRandomValues == "function") return ei.getRandomValues(new Uint8Array(e));
	if (ei && typeof ei.randomBytes == "function") return Uint8Array.from(ei.randomBytes(e));
	throw Error("crypto.getRandomValues must be defined");
}
//#endregion
//#region node_modules/@noble/hashes/esm/_md.js
function yi(e, t, n, r) {
	if (typeof e.setBigUint64 == "function") return e.setBigUint64(t, n, r);
	let i = BigInt(32), a = BigInt(4294967295), o = Number(n >> i & a), s = Number(n & a), c = r ? 4 : 0, l = r ? 0 : 4;
	e.setUint32(t + c, o, r), e.setUint32(t + l, s, r);
}
function bi(e, t, n) {
	return e & t ^ ~e & n;
}
function xi(e, t, n) {
	return e & t ^ e & n ^ t & n;
}
var Si = class extends gi {
	constructor(e, t, n, r) {
		super(), this.finished = !1, this.length = 0, this.pos = 0, this.destroyed = !1, this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = r, this.buffer = new Uint8Array(e), this.view = ci(this.buffer);
	}
	update(e) {
		ai(this), e = hi(e), ri(e);
		let { view: t, buffer: n, blockLen: r } = this, i = e.length;
		for (let a = 0; a < i;) {
			let o = Math.min(r - this.pos, i - a);
			if (o === r) {
				let t = ci(e);
				for (; r <= i - a; a += r) this.process(t, a);
			} else n.set(e.subarray(a, a + o), this.pos), this.pos += o, a += o, this.pos === r && (this.process(t, 0), this.pos = 0);
		}
		return this.length += e.length, this.roundClean(), this;
	}
	digestInto(e) {
		ai(this), oi(e, this), this.finished = !0;
		let { buffer: t, view: n, blockLen: r, isLE: i } = this, { pos: a } = this;
		t[a++] = 128, si(this.buffer.subarray(a)), this.padOffset > r - a && (this.process(n, 0), a = 0);
		for (let e = a; e < r; e++) t[e] = 0;
		yi(n, r - 8, BigInt(this.length * 8), i), this.process(n, 0);
		let o = ci(e), s = this.outputLen;
		if (s % 4) throw Error("_sha2: outputLen should be aligned to 32bit");
		let c = s / 4, l = this.get();
		if (c > l.length) throw Error("_sha2: outputLen bigger than state");
		for (let e = 0; e < c; e++) o.setUint32(4 * e, l[e], i);
	}
	digest() {
		let { buffer: e, outputLen: t } = this;
		this.digestInto(e);
		let n = e.slice(0, t);
		return this.destroy(), n;
	}
	_cloneInto(e) {
		e ||= new this.constructor(), e.set(...this.get());
		let { blockLen: t, buffer: n, length: r, finished: i, destroyed: a, pos: o } = this;
		return e.destroyed = a, e.finished = i, e.length = r, e.pos = o, r % t && e.buffer.set(n), e;
	}
	clone() {
		return this._cloneInto();
	}
}, R = /* @__PURE__ */ Uint32Array.from([
	1779033703,
	3144134277,
	1013904242,
	2773480762,
	1359893119,
	2600822924,
	528734635,
	1541459225
]), Ci = /* @__PURE__ */ Uint32Array.from([
	1116352408,
	1899447441,
	3049323471,
	3921009573,
	961987163,
	1508970993,
	2453635748,
	2870763221,
	3624381080,
	310598401,
	607225278,
	1426881987,
	1925078388,
	2162078206,
	2614888103,
	3248222580,
	3835390401,
	4022224774,
	264347078,
	604807628,
	770255983,
	1249150122,
	1555081692,
	1996064986,
	2554220882,
	2821834349,
	2952996808,
	3210313671,
	3336571891,
	3584528711,
	113926993,
	338241895,
	666307205,
	773529912,
	1294757372,
	1396182291,
	1695183700,
	1986661051,
	2177026350,
	2456956037,
	2730485921,
	2820302411,
	3259730800,
	3345764771,
	3516065817,
	3600352804,
	4094571909,
	275423344,
	430227734,
	506948616,
	659060556,
	883997877,
	958139571,
	1322822218,
	1537002063,
	1747873779,
	1955562222,
	2024104815,
	2227730452,
	2361852424,
	2428436474,
	2756734187,
	3204031479,
	3329325298
]), z = /* @__PURE__ */ new Uint32Array(64), wi = class extends Si {
	constructor(e = 32) {
		super(64, e, 8, !1), this.A = R[0] | 0, this.B = R[1] | 0, this.C = R[2] | 0, this.D = R[3] | 0, this.E = R[4] | 0, this.F = R[5] | 0, this.G = R[6] | 0, this.H = R[7] | 0;
	}
	get() {
		let { A: e, B: t, C: n, D: r, E: i, F: a, G: o, H: s } = this;
		return [
			e,
			t,
			n,
			r,
			i,
			a,
			o,
			s
		];
	}
	set(e, t, n, r, i, a, o, s) {
		this.A = e | 0, this.B = t | 0, this.C = n | 0, this.D = r | 0, this.E = i | 0, this.F = a | 0, this.G = o | 0, this.H = s | 0;
	}
	process(e, t) {
		for (let n = 0; n < 16; n++, t += 4) z[n] = e.getUint32(t, !1);
		for (let e = 16; e < 64; e++) {
			let t = z[e - 15], n = z[e - 2], r = F(t, 7) ^ F(t, 18) ^ t >>> 3, i = F(n, 17) ^ F(n, 19) ^ n >>> 10;
			z[e] = i + z[e - 7] + r + z[e - 16] | 0;
		}
		let { A: n, B: r, C: i, D: a, E: o, F: s, G: c, H: l } = this;
		for (let e = 0; e < 64; e++) {
			let t = F(o, 6) ^ F(o, 11) ^ F(o, 25), u = l + t + bi(o, s, c) + Ci[e] + z[e] | 0, d = (F(n, 2) ^ F(n, 13) ^ F(n, 22)) + xi(n, r, i) | 0;
			l = c, c = s, s = o, o = a + u | 0, a = i, i = r, r = n, n = u + d | 0;
		}
		n = n + this.A | 0, r = r + this.B | 0, i = i + this.C | 0, a = a + this.D | 0, o = o + this.E | 0, s = s + this.F | 0, c = c + this.G | 0, l = l + this.H | 0, this.set(n, r, i, a, o, s, c, l);
	}
	roundClean() {
		si(z);
	}
	destroy() {
		this.set(0, 0, 0, 0, 0, 0, 0, 0), si(this.buffer);
	}
}, Ti = /* @__PURE__ */ _i(() => new wi()), Ei = class extends gi {
	constructor(e, t) {
		super(), this.finished = !1, this.destroyed = !1, ii(e);
		let n = hi(t);
		if (this.iHash = e.create(), typeof this.iHash.update != "function") throw Error("Expected instance of class which extends utils.Hash");
		this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
		let r = this.blockLen, i = new Uint8Array(r);
		i.set(n.length > r ? e.create().update(n).digest() : n);
		for (let e = 0; e < i.length; e++) i[e] ^= 54;
		this.iHash.update(i), this.oHash = e.create();
		for (let e = 0; e < i.length; e++) i[e] ^= 106;
		this.oHash.update(i), si(i);
	}
	update(e) {
		return ai(this), this.iHash.update(e), this;
	}
	digestInto(e) {
		ai(this), ri(e, this.outputLen), this.finished = !0, this.iHash.digestInto(e), this.oHash.update(e), this.oHash.digestInto(e), this.destroy();
	}
	digest() {
		let e = new Uint8Array(this.oHash.outputLen);
		return this.digestInto(e), e;
	}
	_cloneInto(e) {
		e ||= Object.create(Object.getPrototypeOf(this), {});
		let { oHash: t, iHash: n, finished: r, destroyed: i, blockLen: a, outputLen: o } = this;
		return e = e, e.finished = r, e.destroyed = i, e.blockLen = a, e.outputLen = o, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
	}
	clone() {
		return this._cloneInto();
	}
	destroy() {
		this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
	}
}, Di = (e, t, n) => new Ei(e, t).update(n).digest();
Di.create = (e, t) => new Ei(e, t);
//#endregion
//#region node_modules/@noble/curves/esm/utils.js
var Oi = /* @__PURE__ */ BigInt(0), ki = /* @__PURE__ */ BigInt(1);
function Ai(e, t = "") {
	if (typeof e != "boolean") {
		let n = t && `"${t}"`;
		throw Error(n + "expected boolean, got type=" + typeof e);
	}
	return e;
}
function B(e, t, n = "") {
	let r = ti(e), i = e?.length, a = t !== void 0;
	if (!r || a && i !== t) {
		let o = n && `"${n}" `, s = a ? ` of length ${t}` : "", c = r ? `length=${i}` : `type=${typeof e}`;
		throw Error(o + "expected Uint8Array" + s + ", got " + c);
	}
	return e;
}
function ji(e) {
	let t = e.toString(16);
	return t.length & 1 ? "0" + t : t;
}
function Mi(e) {
	if (typeof e != "string") throw Error("hex string expected, got " + typeof e);
	return e === "" ? Oi : BigInt("0x" + e);
}
function Ni(e) {
	return Mi(di(e));
}
function Pi(e) {
	return ri(e), Mi(di(Uint8Array.from(e).reverse()));
}
function Fi(e, t) {
	return pi(e.toString(16).padStart(t * 2, "0"));
}
function Ii(e, t) {
	return Fi(e, t).reverse();
}
function V(e, t, n) {
	let r;
	if (typeof t == "string") try {
		r = pi(t);
	} catch (t) {
		throw Error(e + " must be hex string or Uint8Array, cause: " + t);
	}
	else if (ti(t)) r = Uint8Array.from(t);
	else throw Error(e + " must be hex string or Uint8Array");
	let i = r.length;
	if (typeof n == "number" && i !== n) throw Error(e + " of length " + n + " expected, got " + i);
	return r;
}
var Li = (e) => typeof e == "bigint" && Oi <= e;
function Ri(e, t, n) {
	return Li(e) && Li(t) && Li(n) && t <= e && e < n;
}
function zi(e, t, n, r) {
	if (!Ri(t, n, r)) throw Error("expected valid " + e + ": " + n + " <= n < " + r + ", got " + t);
}
function Bi(e) {
	let t = 0;
	for (; e > Oi; e >>= ki, t += 1);
	return t;
}
var Vi = (e) => (ki << BigInt(e)) - ki;
function Hi(e, t, n) {
	if (typeof e != "number" || e < 2) throw Error("hashLen must be a number");
	if (typeof t != "number" || t < 2) throw Error("qByteLen must be a number");
	if (typeof n != "function") throw Error("hmacFn must be a function");
	let r = (e) => new Uint8Array(e), i = (e) => Uint8Array.of(e), a = r(e), o = r(e), s = 0, c = () => {
		a.fill(1), o.fill(0), s = 0;
	}, l = (...e) => n(o, a, ...e), u = (e = r(0)) => {
		o = l(i(0), e), a = l(), e.length !== 0 && (o = l(i(1), e), a = l());
	}, d = () => {
		if (s++ >= 1e3) throw Error("drbg: tried 1000 values");
		let e = 0, n = [];
		for (; e < t;) {
			a = l();
			let t = a.slice();
			n.push(t), e += a.length;
		}
		return L(...n);
	};
	return (e, t) => {
		c(), u(e);
		let n;
		for (; !(n = t(d()));) u();
		return c(), n;
	};
}
function Ui(e, t, n = {}) {
	if (!e || typeof e != "object") throw Error("expected valid options object");
	function r(t, n, r) {
		let i = e[t];
		if (r && i === void 0) return;
		let a = typeof i;
		if (a !== n || i === null) throw Error(`param "${t}" is invalid: expected ${n}, got ${a}`);
	}
	Object.entries(t).forEach(([e, t]) => r(e, t, !1)), Object.entries(n).forEach(([e, t]) => r(e, t, !0));
}
function Wi(e) {
	let t = /* @__PURE__ */ new WeakMap();
	return (n, ...r) => {
		let i = t.get(n);
		if (i !== void 0) return i;
		let a = e(n, ...r);
		return t.set(n, a), a;
	};
}
//#endregion
//#region node_modules/@noble/curves/esm/abstract/modular.js
var H = BigInt(0), U = BigInt(1), W = /* @__PURE__ */ BigInt(2), Gi = /* @__PURE__ */ BigInt(3), Ki = /* @__PURE__ */ BigInt(4), qi = /* @__PURE__ */ BigInt(5), Ji = /* @__PURE__ */ BigInt(7), Yi = /* @__PURE__ */ BigInt(8), Xi = /* @__PURE__ */ BigInt(9), Zi = /* @__PURE__ */ BigInt(16);
function G(e, t) {
	let n = e % t;
	return n >= H ? n : t + n;
}
function K(e, t, n) {
	let r = e;
	for (; t-- > H;) r *= r, r %= n;
	return r;
}
function Qi(e, t) {
	if (e === H) throw Error("invert: expected non-zero number");
	if (t <= H) throw Error("invert: expected positive modulus, got " + t);
	let n = G(e, t), r = t, i = H, a = U, o = U, s = H;
	for (; n !== H;) {
		let e = r / n, t = r % n, c = i - o * e, l = a - s * e;
		r = n, n = t, i = o, a = s, o = c, s = l;
	}
	if (r !== U) throw Error("invert: does not exist");
	return G(i, t);
}
function $i(e, t, n) {
	if (!e.eql(e.sqr(t), n)) throw Error("Cannot find square root");
}
function ea(e, t) {
	let n = (e.ORDER + U) / Ki, r = e.pow(t, n);
	return $i(e, r, t), r;
}
function ta(e, t) {
	let n = (e.ORDER - qi) / Yi, r = e.mul(t, W), i = e.pow(r, n), a = e.mul(t, i), o = e.mul(e.mul(a, W), i), s = e.mul(a, e.sub(o, e.ONE));
	return $i(e, s, t), s;
}
function na(e) {
	let t = da(e), n = ra(e), r = n(t, t.neg(t.ONE)), i = n(t, r), a = n(t, t.neg(r)), o = (e + Ji) / Zi;
	return (e, t) => {
		let n = e.pow(t, o), s = e.mul(n, r), c = e.mul(n, i), l = e.mul(n, a), u = e.eql(e.sqr(s), t), d = e.eql(e.sqr(c), t);
		n = e.cmov(n, s, u), s = e.cmov(l, c, d);
		let f = e.eql(e.sqr(s), t), p = e.cmov(n, s, f);
		return $i(e, p, t), p;
	};
}
function ra(e) {
	if (e < Gi) throw Error("sqrt is not defined for small field");
	let t = e - U, n = 0;
	for (; t % W === H;) t /= W, n++;
	let r = W, i = da(e);
	for (; la(i, r) === 1;) if (r++ > 1e3) throw Error("Cannot find square root: probably non-prime P");
	if (n === 1) return ea;
	let a = i.pow(r, t), o = (t + U) / W;
	return function(e, r) {
		if (e.is0(r)) return r;
		if (la(e, r) !== 1) throw Error("Cannot find square root");
		let i = n, s = e.mul(e.ONE, a), c = e.pow(r, t), l = e.pow(r, o);
		for (; !e.eql(c, e.ONE);) {
			if (e.is0(c)) return e.ZERO;
			let t = 1, n = e.sqr(c);
			for (; !e.eql(n, e.ONE);) if (t++, n = e.sqr(n), t === i) throw Error("Cannot find square root");
			let r = U << BigInt(i - t - 1), a = e.pow(s, r);
			i = t, s = e.sqr(a), c = e.mul(c, s), l = e.mul(l, a);
		}
		return l;
	};
}
function ia(e) {
	return e % Ki === Gi ? ea : e % Yi === qi ? ta : e % Zi === Xi ? na(e) : ra(e);
}
var aa = [
	"create",
	"isValid",
	"is0",
	"neg",
	"inv",
	"sqrt",
	"sqr",
	"eql",
	"add",
	"sub",
	"mul",
	"pow",
	"div",
	"addN",
	"subN",
	"mulN",
	"sqrN"
];
function oa(e) {
	return Ui(e, aa.reduce((e, t) => (e[t] = "function", e), {
		ORDER: "bigint",
		MASK: "bigint",
		BYTES: "number",
		BITS: "number"
	})), e;
}
function sa(e, t, n) {
	if (n < H) throw Error("invalid exponent, negatives unsupported");
	if (n === H) return e.ONE;
	if (n === U) return t;
	let r = e.ONE, i = t;
	for (; n > H;) n & U && (r = e.mul(r, i)), i = e.sqr(i), n >>= U;
	return r;
}
function ca(e, t, n = !1) {
	let r = Array(t.length).fill(n ? e.ZERO : void 0), i = t.reduce((t, n, i) => e.is0(n) ? t : (r[i] = t, e.mul(t, n)), e.ONE), a = e.inv(i);
	return t.reduceRight((t, n, i) => e.is0(n) ? t : (r[i] = e.mul(t, r[i]), e.mul(t, n)), a), r;
}
function la(e, t) {
	let n = (e.ORDER - U) / W, r = e.pow(t, n), i = e.eql(r, e.ONE), a = e.eql(r, e.ZERO), o = e.eql(r, e.neg(e.ONE));
	if (!i && !a && !o) throw Error("invalid Legendre symbol result");
	return i ? 1 : a ? 0 : -1;
}
function ua(e, t) {
	t !== void 0 && ni(t);
	let n = t === void 0 ? e.toString(2).length : t;
	return {
		nBitLength: n,
		nByteLength: Math.ceil(n / 8)
	};
}
function da(e, t, n = !1, r = {}) {
	if (e <= H) throw Error("invalid field: expected ORDER > 0, got " + e);
	let i, a, o = !1, s;
	if (typeof t == "object" && t) {
		if (r.sqrt || n) throw Error("cannot specify opts in two arguments");
		let e = t;
		e.BITS && (i = e.BITS), e.sqrt && (a = e.sqrt), typeof e.isLE == "boolean" && (n = e.isLE), typeof e.modFromBytes == "boolean" && (o = e.modFromBytes), s = e.allowedLengths;
	} else typeof t == "number" && (i = t), r.sqrt && (a = r.sqrt);
	let { nBitLength: c, nByteLength: l } = ua(e, i);
	if (l > 2048) throw Error("invalid field: expected ORDER of <= 2048 bytes");
	let u, d = Object.freeze({
		ORDER: e,
		isLE: n,
		BITS: c,
		BYTES: l,
		MASK: Vi(c),
		ZERO: H,
		ONE: U,
		allowedLengths: s,
		create: (t) => G(t, e),
		isValid: (t) => {
			if (typeof t != "bigint") throw Error("invalid field element: expected bigint, got " + typeof t);
			return H <= t && t < e;
		},
		is0: (e) => e === H,
		isValidNot0: (e) => !d.is0(e) && d.isValid(e),
		isOdd: (e) => (e & U) === U,
		neg: (t) => G(-t, e),
		eql: (e, t) => e === t,
		sqr: (t) => G(t * t, e),
		add: (t, n) => G(t + n, e),
		sub: (t, n) => G(t - n, e),
		mul: (t, n) => G(t * n, e),
		pow: (e, t) => sa(d, e, t),
		div: (t, n) => G(t * Qi(n, e), e),
		sqrN: (e) => e * e,
		addN: (e, t) => e + t,
		subN: (e, t) => e - t,
		mulN: (e, t) => e * t,
		inv: (t) => Qi(t, e),
		sqrt: a || ((t) => (u ||= ia(e), u(d, t))),
		toBytes: (e) => n ? Ii(e, l) : Fi(e, l),
		fromBytes: (t, r = !0) => {
			if (s) {
				if (!s.includes(t.length) || t.length > l) throw Error("Field.fromBytes: expected " + s + " bytes, got " + t.length);
				let e = new Uint8Array(l);
				e.set(t, n ? 0 : e.length - t.length), t = e;
			}
			if (t.length !== l) throw Error("Field.fromBytes: expected " + l + " bytes, got " + t.length);
			let i = n ? Pi(t) : Ni(t);
			if (o && (i = G(i, e)), !r && !d.isValid(i)) throw Error("invalid field element: outside of range 0..ORDER");
			return i;
		},
		invertBatch: (e) => ca(d, e),
		cmov: (e, t, n) => n ? t : e
	});
	return Object.freeze(d);
}
function fa(e) {
	if (typeof e != "bigint") throw Error("field order must be bigint");
	let t = e.toString(2).length;
	return Math.ceil(t / 8);
}
function pa(e) {
	let t = fa(e);
	return t + Math.ceil(t / 2);
}
function ma(e, t, n = !1) {
	let r = e.length, i = fa(t), a = pa(t);
	if (r < 16 || r < a || r > 1024) throw Error("expected " + a + "-1024 bytes of input, got " + r);
	let o = G(n ? Pi(e) : Ni(e), t - U) + U;
	return n ? Ii(o, i) : Fi(o, i);
}
//#endregion
//#region node_modules/@noble/curves/esm/abstract/curve.js
var ha = BigInt(0), q = BigInt(1);
function ga(e, t) {
	let n = t.negate();
	return e ? n : t;
}
function _a(e, t) {
	let n = ca(e.Fp, t.map((e) => e.Z));
	return t.map((t, r) => e.fromAffine(t.toAffine(n[r])));
}
function va(e, t) {
	if (!Number.isSafeInteger(e) || e <= 0 || e > t) throw Error("invalid window size, expected [1.." + t + "], got W=" + e);
}
function ya(e, t) {
	va(e, t);
	let n = Math.ceil(t / e) + 1, r = 2 ** (e - 1), i = 2 ** e;
	return {
		windows: n,
		windowSize: r,
		mask: Vi(e),
		maxNumber: i,
		shiftBy: BigInt(e)
	};
}
function ba(e, t, n) {
	let { windowSize: r, mask: i, maxNumber: a, shiftBy: o } = n, s = Number(e & i), c = e >> o;
	s > r && (s -= a, c += q);
	let l = t * r, u = l + Math.abs(s) - 1, d = s === 0, f = s < 0, p = t % 2 != 0;
	return {
		nextN: c,
		offset: u,
		isZero: d,
		isNeg: f,
		isNegF: p,
		offsetF: l
	};
}
function xa(e, t) {
	if (!Array.isArray(e)) throw Error("array expected");
	e.forEach((e, n) => {
		if (!(e instanceof t)) throw Error("invalid point at index " + n);
	});
}
function Sa(e, t) {
	if (!Array.isArray(e)) throw Error("array of scalars expected");
	e.forEach((e, n) => {
		if (!t.isValid(e)) throw Error("invalid scalar at index " + n);
	});
}
var Ca = /* @__PURE__ */ new WeakMap(), wa = /* @__PURE__ */ new WeakMap();
function Ta(e) {
	return wa.get(e) || 1;
}
function Ea(e) {
	if (e !== ha) throw Error("invalid wNAF");
}
var Da = class {
	constructor(e, t) {
		this.BASE = e.BASE, this.ZERO = e.ZERO, this.Fn = e.Fn, this.bits = t;
	}
	_unsafeLadder(e, t, n = this.ZERO) {
		let r = e;
		for (; t > ha;) t & q && (n = n.add(r)), r = r.double(), t >>= q;
		return n;
	}
	precomputeWindow(e, t) {
		let { windows: n, windowSize: r } = ya(t, this.bits), i = [], a = e, o = a;
		for (let e = 0; e < n; e++) {
			o = a, i.push(o);
			for (let e = 1; e < r; e++) o = o.add(a), i.push(o);
			a = o.double();
		}
		return i;
	}
	wNAF(e, t, n) {
		if (!this.Fn.isValid(n)) throw Error("invalid scalar");
		let r = this.ZERO, i = this.BASE, a = ya(e, this.bits);
		for (let e = 0; e < a.windows; e++) {
			let { nextN: o, offset: s, isZero: c, isNeg: l, isNegF: u, offsetF: d } = ba(n, e, a);
			n = o, c ? i = i.add(ga(u, t[d])) : r = r.add(ga(l, t[s]));
		}
		return Ea(n), {
			p: r,
			f: i
		};
	}
	wNAFUnsafe(e, t, n, r = this.ZERO) {
		let i = ya(e, this.bits);
		for (let e = 0; e < i.windows && n !== ha; e++) {
			let { nextN: a, offset: o, isZero: s, isNeg: c } = ba(n, e, i);
			if (n = a, !s) {
				let e = t[o];
				r = r.add(c ? e.negate() : e);
			}
		}
		return Ea(n), r;
	}
	getPrecomputes(e, t, n) {
		let r = Ca.get(t);
		return r || (r = this.precomputeWindow(t, e), e !== 1 && (typeof n == "function" && (r = n(r)), Ca.set(t, r))), r;
	}
	cached(e, t, n) {
		let r = Ta(e);
		return this.wNAF(r, this.getPrecomputes(r, e, n), t);
	}
	unsafe(e, t, n, r) {
		let i = Ta(e);
		return i === 1 ? this._unsafeLadder(e, t, r) : this.wNAFUnsafe(i, this.getPrecomputes(i, e, n), t, r);
	}
	createCache(e, t) {
		va(t, this.bits), wa.set(e, t), Ca.delete(e);
	}
	hasCache(e) {
		return Ta(e) !== 1;
	}
};
function Oa(e, t, n, r) {
	let i = t, a = e.ZERO, o = e.ZERO;
	for (; n > ha || r > ha;) n & q && (a = a.add(i)), r & q && (o = o.add(i)), i = i.double(), n >>= q, r >>= q;
	return {
		p1: a,
		p2: o
	};
}
function ka(e, t, n, r) {
	xa(n, e), Sa(r, t);
	let i = n.length, a = r.length;
	if (i !== a) throw Error("arrays of points and scalars must have equal length");
	let o = e.ZERO, s = Bi(BigInt(i)), c = 1;
	s > 12 ? c = s - 3 : s > 4 ? c = s - 2 : s > 0 && (c = 2);
	let l = Vi(c), u = Array(Number(l) + 1).fill(o), d = Math.floor((t.BITS - 1) / c) * c, f = o;
	for (let e = d; e >= 0; e -= c) {
		u.fill(o);
		for (let t = 0; t < a; t++) {
			let i = r[t], a = Number(i >> BigInt(e) & l);
			u[a] = u[a].add(n[t]);
		}
		let t = o;
		for (let e = u.length - 1, n = o; e > 0; e--) n = n.add(u[e]), t = t.add(n);
		if (f = f.add(t), e !== 0) for (let e = 0; e < c; e++) f = f.double();
	}
	return f;
}
function Aa(e, t, n) {
	if (t) {
		if (t.ORDER !== e) throw Error("Field.ORDER must match order: Fp == p, Fn == n");
		return oa(t), t;
	}
	return da(e, { isLE: n });
}
function ja(e, t, n = {}, r) {
	if (r === void 0 && (r = e === "edwards"), !t || typeof t != "object") throw Error(`expected valid ${e} CURVE object`);
	for (let e of [
		"p",
		"n",
		"h"
	]) {
		let n = t[e];
		if (!(typeof n == "bigint" && n > ha)) throw Error(`CURVE.${e} must be positive bigint`);
	}
	let i = Aa(t.p, n.Fp, r), a = Aa(t.n, n.Fn, r), o = [
		"Gx",
		"Gy",
		"a",
		e === "weierstrass" ? "b" : "d"
	];
	for (let e of o) if (!i.isValid(t[e])) throw Error(`CURVE.${e} must be valid field element of CURVE.Fp`);
	return t = Object.freeze(Object.assign({}, t)), {
		CURVE: t,
		Fp: i,
		Fn: a
	};
}
//#endregion
//#region node_modules/@noble/curves/esm/abstract/weierstrass.js
var Ma = (e, t) => (e + (e >= 0 ? t : -t) / La) / t;
function Na(e, t, n) {
	let [[r, i], [a, o]] = t, s = Ma(o * e, n), c = Ma(-i * e, n), l = e - s * r - c * a, u = -s * i - c * o, d = l < Y, f = u < Y;
	d && (l = -l), f && (u = -u);
	let p = Vi(Math.ceil(Bi(n) / 2)) + Ia;
	if (l < Y || l >= p || u < Y || u >= p) throw Error("splitScalar (endomorphism): failed, k=" + e);
	return {
		k1neg: d,
		k1: l,
		k2neg: f,
		k2: u
	};
}
function Pa(e) {
	if (![
		"compact",
		"recovered",
		"der"
	].includes(e)) throw Error("Signature format must be \"compact\", \"recovered\", or \"der\"");
	return e;
}
function Fa(e, t) {
	let n = {};
	for (let r of Object.keys(t)) n[r] = e[r] === void 0 ? t[r] : e[r];
	return Ai(n.lowS, "lowS"), Ai(n.prehash, "prehash"), n.format !== void 0 && Pa(n.format), n;
}
var J = {
	Err: class extends Error {
		constructor(e = "") {
			super(e);
		}
	},
	_tlv: {
		encode: (e, t) => {
			let { Err: n } = J;
			if (e < 0 || e > 256) throw new n("tlv.encode: wrong tag");
			if (t.length & 1) throw new n("tlv.encode: unpadded data");
			let r = t.length / 2, i = ji(r);
			if (i.length / 2 & 128) throw new n("tlv.encode: long form length too big");
			let a = r > 127 ? ji(i.length / 2 | 128) : "";
			return ji(e) + a + i + t;
		},
		decode(e, t) {
			let { Err: n } = J, r = 0;
			if (e < 0 || e > 256) throw new n("tlv.encode: wrong tag");
			if (t.length < 2 || t[r++] !== e) throw new n("tlv.decode: wrong tlv");
			let i = t[r++], a = !!(i & 128), o = 0;
			if (!a) o = i;
			else {
				let e = i & 127;
				if (!e) throw new n("tlv.decode(long): indefinite length not supported");
				if (e > 4) throw new n("tlv.decode(long): byte length is too big");
				let a = t.subarray(r, r + e);
				if (a.length !== e) throw new n("tlv.decode: length bytes not complete");
				if (a[0] === 0) throw new n("tlv.decode(long): zero leftmost byte");
				for (let e of a) o = o << 8 | e;
				if (r += e, o < 128) throw new n("tlv.decode(long): not minimal encoding");
			}
			let s = t.subarray(r, r + o);
			if (s.length !== o) throw new n("tlv.decode: wrong value length");
			return {
				v: s,
				l: t.subarray(r + o)
			};
		}
	},
	_int: {
		encode(e) {
			let { Err: t } = J;
			if (e < Y) throw new t("integer: negative integers are not allowed");
			let n = ji(e);
			if (Number.parseInt(n[0], 16) & 8 && (n = "00" + n), n.length & 1) throw new t("unexpected DER parsing assertion: unpadded hex");
			return n;
		},
		decode(e) {
			let { Err: t } = J;
			if (e[0] & 128) throw new t("invalid signature integer: negative");
			if (e[0] === 0 && !(e[1] & 128)) throw new t("invalid signature integer: unnecessary leading zero");
			return Ni(e);
		}
	},
	toSig(e) {
		let { Err: t, _int: n, _tlv: r } = J, i = V("signature", e), { v: a, l: o } = r.decode(48, i);
		if (o.length) throw new t("invalid signature: left bytes after parsing");
		let { v: s, l: c } = r.decode(2, a), { v: l, l: u } = r.decode(2, c);
		if (u.length) throw new t("invalid signature: left bytes after parsing");
		return {
			r: n.decode(s),
			s: n.decode(l)
		};
	},
	hexFromSig(e) {
		let { _tlv: t, _int: n } = J, r = t.encode(2, n.encode(e.r)) + t.encode(2, n.encode(e.s));
		return t.encode(48, r);
	}
}, Y = BigInt(0), Ia = BigInt(1), La = BigInt(2), Ra = BigInt(3), za = BigInt(4);
function Ba(e, t) {
	let { BYTES: n } = e, r;
	if (typeof t == "bigint") r = t;
	else {
		let i = V("private key", t);
		try {
			r = e.fromBytes(i);
		} catch {
			throw Error(`invalid private key: expected ui8a of size ${n}, got ${typeof t}`);
		}
	}
	if (!e.isValidNot0(r)) throw Error("invalid private key: out of range [1..N-1]");
	return r;
}
function Va(e, t = {}) {
	let n = ja("weierstrass", e, t), { Fp: r, Fn: i } = n, a = n.CURVE, { h: o, n: s } = a;
	Ui(t, {}, {
		allowInfinityPoint: "boolean",
		clearCofactor: "function",
		isTorsionFree: "function",
		fromBytes: "function",
		toBytes: "function",
		endo: "object",
		wrapPrivateKey: "boolean"
	});
	let { endo: c } = t;
	if (c && (!r.is0(a.a) || typeof c.beta != "bigint" || !Array.isArray(c.basises))) throw Error("invalid endo: expected \"beta\": bigint and \"basises\": array");
	let l = Ua(r, i);
	function u() {
		if (!r.isOdd) throw Error("compression is not supported: Field does not have .isOdd()");
	}
	function d(e, t, n) {
		let { x: i, y: a } = t.toAffine(), o = r.toBytes(i);
		return Ai(n, "isCompressed"), n ? (u(), L(Ha(!r.isOdd(a)), o)) : L(Uint8Array.of(4), o, r.toBytes(a));
	}
	function f(e) {
		B(e, void 0, "Point");
		let { publicKey: t, publicKeyUncompressed: n } = l, i = e.length, a = e[0], o = e.subarray(1);
		if (i === t && (a === 2 || a === 3)) {
			let e = r.fromBytes(o);
			if (!r.isValid(e)) throw Error("bad point: is not on curve, wrong x");
			let t = h(e), n;
			try {
				n = r.sqrt(t);
			} catch (e) {
				let t = e instanceof Error ? ": " + e.message : "";
				throw Error("bad point: is not on curve, sqrt error" + t);
			}
			u();
			let i = r.isOdd(n);
			return (a & 1) == 1 !== i && (n = r.neg(n)), {
				x: e,
				y: n
			};
		}
		if (i === n && a === 4) {
			let e = r.BYTES, t = r.fromBytes(o.subarray(0, e)), n = r.fromBytes(o.subarray(e, e * 2));
			if (!g(t, n)) throw Error("bad point: is not on curve");
			return {
				x: t,
				y: n
			};
		}
		throw Error(`bad point: got length ${i}, expected compressed=${t} or uncompressed=${n}`);
	}
	let p = t.toBytes || d, m = t.fromBytes || f;
	function h(e) {
		let t = r.sqr(e), n = r.mul(t, e);
		return r.add(r.add(n, r.mul(e, a.a)), a.b);
	}
	function g(e, t) {
		let n = r.sqr(t), i = h(e);
		return r.eql(n, i);
	}
	if (!g(a.Gx, a.Gy)) throw Error("bad curve params: generator point");
	let _ = r.mul(r.pow(a.a, Ra), za), v = r.mul(r.sqr(a.b), BigInt(27));
	if (r.is0(r.add(_, v))) throw Error("bad curve params: a or b");
	function y(e, t, n = !1) {
		if (!r.isValid(t) || n && r.is0(t)) throw Error(`bad point coordinate ${e}`);
		return t;
	}
	function b(e) {
		if (!(e instanceof T)) throw Error("ProjectivePoint expected");
	}
	function x(e) {
		if (!c || !c.basises) throw Error("no endo");
		return Na(e, c.basises, i.ORDER);
	}
	let S = Wi((e, t) => {
		let { X: n, Y: i, Z: a } = e;
		if (r.eql(a, r.ONE)) return {
			x: n,
			y: i
		};
		let o = e.is0();
		t ??= o ? r.ONE : r.inv(a);
		let s = r.mul(n, t), c = r.mul(i, t), l = r.mul(a, t);
		if (o) return {
			x: r.ZERO,
			y: r.ZERO
		};
		if (!r.eql(l, r.ONE)) throw Error("invZ was invalid");
		return {
			x: s,
			y: c
		};
	}), C = Wi((e) => {
		if (e.is0()) {
			if (t.allowInfinityPoint && !r.is0(e.Y)) return;
			throw Error("bad point: ZERO");
		}
		let { x: n, y: i } = e.toAffine();
		if (!r.isValid(n) || !r.isValid(i)) throw Error("bad point: x or y not field elements");
		if (!g(n, i)) throw Error("bad point: equation left != right");
		if (!e.isTorsionFree()) throw Error("bad point: not in prime-order subgroup");
		return !0;
	});
	function w(e, t, n, i, a) {
		return n = new T(r.mul(n.X, e), n.Y, n.Z), t = ga(i, t), n = ga(a, n), t.add(n);
	}
	class T {
		constructor(e, t, n) {
			this.X = y("x", e), this.Y = y("y", t, !0), this.Z = y("z", n), Object.freeze(this);
		}
		static CURVE() {
			return a;
		}
		static fromAffine(e) {
			let { x: t, y: n } = e || {};
			if (!e || !r.isValid(t) || !r.isValid(n)) throw Error("invalid affine point");
			if (e instanceof T) throw Error("projective point not allowed");
			return r.is0(t) && r.is0(n) ? T.ZERO : new T(t, n, r.ONE);
		}
		static fromBytes(e) {
			let t = T.fromAffine(m(B(e, void 0, "point")));
			return t.assertValidity(), t;
		}
		static fromHex(e) {
			return T.fromBytes(V("pointHex", e));
		}
		get x() {
			return this.toAffine().x;
		}
		get y() {
			return this.toAffine().y;
		}
		precompute(e = 8, t = !0) {
			return D.createCache(this, e), t || this.multiply(Ra), this;
		}
		assertValidity() {
			C(this);
		}
		hasEvenY() {
			let { y: e } = this.toAffine();
			if (!r.isOdd) throw Error("Field doesn't support isOdd");
			return !r.isOdd(e);
		}
		equals(e) {
			b(e);
			let { X: t, Y: n, Z: i } = this, { X: a, Y: o, Z: s } = e, c = r.eql(r.mul(t, s), r.mul(a, i)), l = r.eql(r.mul(n, s), r.mul(o, i));
			return c && l;
		}
		negate() {
			return new T(this.X, r.neg(this.Y), this.Z);
		}
		double() {
			let { a: e, b: t } = a, n = r.mul(t, Ra), { X: i, Y: o, Z: s } = this, c = r.ZERO, l = r.ZERO, u = r.ZERO, d = r.mul(i, i), f = r.mul(o, o), p = r.mul(s, s), m = r.mul(i, o);
			return m = r.add(m, m), u = r.mul(i, s), u = r.add(u, u), c = r.mul(e, u), l = r.mul(n, p), l = r.add(c, l), c = r.sub(f, l), l = r.add(f, l), l = r.mul(c, l), c = r.mul(m, c), u = r.mul(n, u), p = r.mul(e, p), m = r.sub(d, p), m = r.mul(e, m), m = r.add(m, u), u = r.add(d, d), d = r.add(u, d), d = r.add(d, p), d = r.mul(d, m), l = r.add(l, d), p = r.mul(o, s), p = r.add(p, p), d = r.mul(p, m), c = r.sub(c, d), u = r.mul(p, f), u = r.add(u, u), u = r.add(u, u), new T(c, l, u);
		}
		add(e) {
			b(e);
			let { X: t, Y: n, Z: i } = this, { X: o, Y: s, Z: c } = e, l = r.ZERO, u = r.ZERO, d = r.ZERO, f = a.a, p = r.mul(a.b, Ra), m = r.mul(t, o), h = r.mul(n, s), g = r.mul(i, c), _ = r.add(t, n), v = r.add(o, s);
			_ = r.mul(_, v), v = r.add(m, h), _ = r.sub(_, v), v = r.add(t, i);
			let y = r.add(o, c);
			return v = r.mul(v, y), y = r.add(m, g), v = r.sub(v, y), y = r.add(n, i), l = r.add(s, c), y = r.mul(y, l), l = r.add(h, g), y = r.sub(y, l), d = r.mul(f, v), l = r.mul(p, g), d = r.add(l, d), l = r.sub(h, d), d = r.add(h, d), u = r.mul(l, d), h = r.add(m, m), h = r.add(h, m), g = r.mul(f, g), v = r.mul(p, v), h = r.add(h, g), g = r.sub(m, g), g = r.mul(f, g), v = r.add(v, g), m = r.mul(h, v), u = r.add(u, m), m = r.mul(y, v), l = r.mul(_, l), l = r.sub(l, m), m = r.mul(_, h), d = r.mul(y, d), d = r.add(d, m), new T(l, u, d);
		}
		subtract(e) {
			return this.add(e.negate());
		}
		is0() {
			return this.equals(T.ZERO);
		}
		multiply(e) {
			let { endo: n } = t;
			if (!i.isValidNot0(e)) throw Error("invalid scalar: out of range");
			let r, a, o = (e) => D.cached(this, e, (e) => _a(T, e));
			if (n) {
				let { k1neg: t, k1: i, k2neg: s, k2: c } = x(e), { p: l, f: u } = o(i), { p: d, f } = o(c);
				a = u.add(f), r = w(n.beta, l, d, t, s);
			} else {
				let { p: t, f: n } = o(e);
				r = t, a = n;
			}
			return _a(T, [r, a])[0];
		}
		multiplyUnsafe(e) {
			let { endo: n } = t, r = this;
			if (!i.isValid(e)) throw Error("invalid scalar: out of range");
			if (e === Y || r.is0()) return T.ZERO;
			if (e === Ia) return r;
			if (D.hasCache(this)) return this.multiply(e);
			if (n) {
				let { k1neg: t, k1: i, k2neg: a, k2: o } = x(e), { p1: s, p2: c } = Oa(T, r, i, o);
				return w(n.beta, s, c, t, a);
			}
			return D.unsafe(r, e);
		}
		multiplyAndAddUnsafe(e, t, n) {
			let r = this.multiplyUnsafe(t).add(e.multiplyUnsafe(n));
			return r.is0() ? void 0 : r;
		}
		toAffine(e) {
			return S(this, e);
		}
		isTorsionFree() {
			let { isTorsionFree: e } = t;
			return o === Ia ? !0 : e ? e(T, this) : D.unsafe(this, s).is0();
		}
		clearCofactor() {
			let { clearCofactor: e } = t;
			return o === Ia ? this : e ? e(T, this) : this.multiplyUnsafe(o);
		}
		isSmallOrder() {
			return this.multiplyUnsafe(o).is0();
		}
		toBytes(e = !0) {
			return Ai(e, "isCompressed"), this.assertValidity(), p(T, this, e);
		}
		toHex(e = !0) {
			return di(this.toBytes(e));
		}
		toString() {
			return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
		}
		get px() {
			return this.X;
		}
		get py() {
			return this.X;
		}
		get pz() {
			return this.Z;
		}
		toRawBytes(e = !0) {
			return this.toBytes(e);
		}
		_setWindowSize(e) {
			this.precompute(e);
		}
		static normalizeZ(e) {
			return _a(T, e);
		}
		static msm(e, t) {
			return ka(T, i, e, t);
		}
		static fromPrivateKey(e) {
			return T.BASE.multiply(Ba(i, e));
		}
	}
	T.BASE = new T(a.Gx, a.Gy, r.ONE), T.ZERO = new T(r.ZERO, r.ONE, r.ZERO), T.Fp = r, T.Fn = i;
	let E = i.BITS, D = new Da(T, t.endo ? Math.ceil(E / 2) : E);
	return T.BASE.precompute(8), T;
}
function Ha(e) {
	return Uint8Array.of(e ? 2 : 3);
}
function Ua(e, t) {
	return {
		secretKey: t.BYTES,
		publicKey: 1 + e.BYTES,
		publicKeyUncompressed: 1 + 2 * e.BYTES,
		publicKeyHasPrefix: !0,
		signature: 2 * t.BYTES
	};
}
function Wa(e, t = {}) {
	let { Fn: n } = e, r = t.randomBytes || vi, i = Object.assign(Ua(e.Fp, n), { seed: pa(n.ORDER) });
	function a(e) {
		try {
			return !!Ba(n, e);
		} catch {
			return !1;
		}
	}
	function o(t, n) {
		let { publicKey: r, publicKeyUncompressed: a } = i;
		try {
			let i = t.length;
			return n === !0 && i !== r || n === !1 && i !== a ? !1 : !!e.fromBytes(t);
		} catch {
			return !1;
		}
	}
	function s(e = r(i.seed)) {
		return ma(B(e, i.seed, "seed"), n.ORDER);
	}
	function c(t, r = !0) {
		return e.BASE.multiply(Ba(n, t)).toBytes(r);
	}
	function l(e) {
		let t = s(e);
		return {
			secretKey: t,
			publicKey: c(t)
		};
	}
	function u(t) {
		if (typeof t == "bigint") return !1;
		if (t instanceof e) return !0;
		let { secretKey: r, publicKey: a, publicKeyUncompressed: o } = i;
		if (n.allowedLengths || r === a) return;
		let s = V("key", t).length;
		return s === a || s === o;
	}
	function d(t, r, i = !0) {
		if (u(t) === !0) throw Error("first arg must be private key");
		if (u(r) === !1) throw Error("second arg must be public key");
		let a = Ba(n, t);
		return e.fromHex(r).multiply(a).toBytes(i);
	}
	return Object.freeze({
		getPublicKey: c,
		getSharedSecret: d,
		keygen: l,
		Point: e,
		utils: {
			isValidSecretKey: a,
			isValidPublicKey: o,
			randomSecretKey: s,
			isValidPrivateKey: a,
			randomPrivateKey: s,
			normPrivateKeyToScalar: (e) => Ba(n, e),
			precompute(t = 8, n = e.BASE) {
				return n.precompute(t, !1);
			}
		},
		lengths: i
	});
}
function Ga(e, t, n = {}) {
	ii(t), Ui(n, {}, {
		hmac: "function",
		lowS: "boolean",
		randomBytes: "function",
		bits2int: "function",
		bits2int_modN: "function"
	});
	let r = n.randomBytes || vi, i = n.hmac || ((e, ...n) => Di(t, e, L(...n))), { Fp: a, Fn: o } = e, { ORDER: s, BITS: c } = o, { keygen: l, getPublicKey: u, getSharedSecret: d, utils: f, lengths: p } = Wa(e, n), m = {
		prehash: !1,
		lowS: typeof n.lowS == "boolean" && n.lowS,
		format: void 0,
		extraEntropy: !1
	}, h = "compact";
	function g(e) {
		return e > s >> Ia;
	}
	function _(e, t) {
		if (!o.isValidNot0(t)) throw Error(`invalid signature ${e}: out of range 1..Point.Fn.ORDER`);
		return t;
	}
	function v(e, t) {
		Pa(t);
		let n = p.signature;
		return B(e, t === "compact" ? n : t === "recovered" ? n + 1 : void 0, `${t} signature`);
	}
	class y {
		constructor(e, t, n) {
			this.r = _("r", e), this.s = _("s", t), n != null && (this.recovery = n), Object.freeze(this);
		}
		static fromBytes(e, t = h) {
			v(e, t);
			let n;
			if (t === "der") {
				let { r: t, s: n } = J.toSig(B(e));
				return new y(t, n);
			}
			t === "recovered" && (n = e[0], t = "compact", e = e.subarray(1));
			let r = o.BYTES, i = e.subarray(0, r), a = e.subarray(r, r * 2);
			return new y(o.fromBytes(i), o.fromBytes(a), n);
		}
		static fromHex(e, t) {
			return this.fromBytes(pi(e), t);
		}
		addRecoveryBit(e) {
			return new y(this.r, this.s, e);
		}
		recoverPublicKey(t) {
			let n = a.ORDER, { r, s: i, recovery: c } = this;
			if (c == null || ![
				0,
				1,
				2,
				3
			].includes(c)) throw Error("recovery id invalid");
			if (s * La < n && c > 1) throw Error("recovery id is ambiguous for h>1 curve");
			let l = c === 2 || c === 3 ? r + s : r;
			if (!a.isValid(l)) throw Error("recovery id 2 or 3 invalid");
			let u = a.toBytes(l), d = e.fromBytes(L(Ha(!(c & 1)), u)), f = o.inv(l), p = x(V("msgHash", t)), m = o.create(-p * f), h = o.create(i * f), g = e.BASE.multiplyUnsafe(m).add(d.multiplyUnsafe(h));
			if (g.is0()) throw Error("point at infinify");
			return g.assertValidity(), g;
		}
		hasHighS() {
			return g(this.s);
		}
		toBytes(e = h) {
			if (Pa(e), e === "der") return pi(J.hexFromSig(this));
			let t = o.toBytes(this.r), n = o.toBytes(this.s);
			if (e === "recovered") {
				if (this.recovery == null) throw Error("recovery bit must be present");
				return L(Uint8Array.of(this.recovery), t, n);
			}
			return L(t, n);
		}
		toHex(e) {
			return di(this.toBytes(e));
		}
		assertValidity() {}
		static fromCompact(e) {
			return y.fromBytes(V("sig", e), "compact");
		}
		static fromDER(e) {
			return y.fromBytes(V("sig", e), "der");
		}
		normalizeS() {
			return this.hasHighS() ? new y(this.r, o.neg(this.s), this.recovery) : this;
		}
		toDERRawBytes() {
			return this.toBytes("der");
		}
		toDERHex() {
			return di(this.toBytes("der"));
		}
		toCompactRawBytes() {
			return this.toBytes("compact");
		}
		toCompactHex() {
			return di(this.toBytes("compact"));
		}
	}
	let b = n.bits2int || function(e) {
		if (e.length > 8192) throw Error("input is too large");
		let t = Ni(e), n = e.length * 8 - c;
		return n > 0 ? t >> BigInt(n) : t;
	}, x = n.bits2int_modN || function(e) {
		return o.create(b(e));
	}, S = Vi(c);
	function C(e) {
		return zi("num < 2^" + c, e, Y, S), o.toBytes(e);
	}
	function w(e, n) {
		return B(e, void 0, "message"), n ? B(t(e), void 0, "prehashed message") : e;
	}
	function T(t, n, i) {
		if (["recovered", "canonical"].some((e) => e in i)) throw Error("sign() legacy options not supported");
		let { lowS: a, prehash: s, extraEntropy: c } = Fa(i, m);
		t = w(t, s);
		let l = x(t), u = Ba(o, n), d = [C(u), C(l)];
		if (c != null && c !== !1) {
			let e = c === !0 ? r(p.secretKey) : c;
			d.push(V("extraEntropy", e));
		}
		let f = L(...d), h = l;
		function _(t) {
			let n = b(t);
			if (!o.isValidNot0(n)) return;
			let r = o.inv(n), i = e.BASE.multiply(n).toAffine(), s = o.create(i.x);
			if (s === Y) return;
			let c = o.create(r * o.create(h + s * u));
			if (c === Y) return;
			let l = (i.x === s ? 0 : 2) | Number(i.y & Ia), d = c;
			return a && g(c) && (d = o.neg(c), l ^= 1), new y(s, d, l);
		}
		return {
			seed: f,
			k2sig: _
		};
	}
	function E(e, n, r = {}) {
		e = V("message", e);
		let { seed: a, k2sig: s } = T(e, n, r);
		return Hi(t.outputLen, o.BYTES, i)(a, s);
	}
	function D(e) {
		let t, n = typeof e == "string" || ti(e), r = !n && typeof e == "object" && !!e && typeof e.r == "bigint" && typeof e.s == "bigint";
		if (!n && !r) throw Error("invalid signature, expected Uint8Array, hex string or Signature instance");
		if (r) t = new y(e.r, e.s);
		else if (n) {
			try {
				t = y.fromBytes(V("sig", e), "der");
			} catch (e) {
				if (!(e instanceof J.Err)) throw e;
			}
			if (!t) try {
				t = y.fromBytes(V("sig", e), "compact");
			} catch {
				return !1;
			}
		}
		return t || !1;
	}
	function ee(t, n, r, i = {}) {
		let { lowS: a, prehash: s, format: c } = Fa(i, m);
		if (r = V("publicKey", r), n = w(V("message", n), s), "strict" in i) throw Error("options.strict was renamed to lowS");
		let l = c === void 0 ? D(t) : y.fromBytes(V("sig", t), c);
		if (l === !1) return !1;
		try {
			let t = e.fromBytes(r);
			if (a && l.hasHighS()) return !1;
			let { r: i, s } = l, c = x(n), u = o.inv(s), d = o.create(c * u), f = o.create(i * u), p = e.BASE.multiplyUnsafe(d).add(t.multiplyUnsafe(f));
			return !p.is0() && o.create(p.x) === i;
		} catch {
			return !1;
		}
	}
	function te(e, t, n = {}) {
		let { prehash: r } = Fa(n, m);
		return t = w(t, r), y.fromBytes(e, "recovered").recoverPublicKey(t).toBytes();
	}
	return Object.freeze({
		keygen: l,
		getPublicKey: u,
		getSharedSecret: d,
		utils: f,
		lengths: p,
		Point: e,
		sign: E,
		verify: ee,
		recoverPublicKey: te,
		Signature: y,
		hash: t
	});
}
function Ka(e) {
	let t = {
		a: e.a,
		b: e.b,
		p: e.Fp.ORDER,
		n: e.n,
		h: e.h,
		Gx: e.Gx,
		Gy: e.Gy
	}, n = e.Fp, r = e.allowedPrivateKeyLengths ? Array.from(new Set(e.allowedPrivateKeyLengths.map((e) => Math.ceil(e / 2)))) : void 0;
	return {
		CURVE: t,
		curveOpts: {
			Fp: n,
			Fn: da(t.n, {
				BITS: e.nBitLength,
				allowedLengths: r,
				modFromBytes: e.wrapPrivateKey
			}),
			allowInfinityPoint: e.allowInfinityPoint,
			endo: e.endo,
			isTorsionFree: e.isTorsionFree,
			clearCofactor: e.clearCofactor,
			fromBytes: e.fromBytes,
			toBytes: e.toBytes
		}
	};
}
function qa(e) {
	let { CURVE: t, curveOpts: n } = Ka(e), r = {
		hmac: e.hmac,
		randomBytes: e.randomBytes,
		lowS: e.lowS,
		bits2int: e.bits2int,
		bits2int_modN: e.bits2int_modN
	};
	return {
		CURVE: t,
		curveOpts: n,
		hash: e.hash,
		ecdsaOpts: r
	};
}
function Ja(e, t) {
	let n = t.Point;
	return Object.assign({}, t, {
		ProjectivePoint: n,
		CURVE: Object.assign({}, e, ua(n.Fn.ORDER, n.Fn.BITS))
	});
}
function Ya(e) {
	let { CURVE: t, curveOpts: n, hash: r, ecdsaOpts: i } = qa(e);
	return Ja(e, Ga(Va(t, n), r, i));
}
//#endregion
//#region node_modules/@noble/curves/esm/_shortw_utils.js
function Xa(e, t) {
	let n = (t) => Ya({
		...e,
		hash: t
	});
	return {
		...n(t),
		create: n
	};
}
//#endregion
//#region node_modules/@noble/curves/esm/secp256k1.js
var Za = {
	p: BigInt("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f"),
	n: BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"),
	h: BigInt(1),
	a: BigInt(0),
	b: BigInt(7),
	Gx: BigInt("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"),
	Gy: BigInt("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8")
}, Qa = {
	beta: BigInt("0x7ae96a2b657c07106e64479eac3434e99cf0497512f58995c1396c28719501ee"),
	basises: [[BigInt("0x3086d221a7d46bcde86c90e49284eb15"), -BigInt("0xe4437ed6010e88286f547fa90abfe4c3")], [BigInt("0x114ca50f7a8e2f3f657c1108d9d44cfd8"), BigInt("0x3086d221a7d46bcde86c90e49284eb15")]]
}, $a = /* @__PURE__ */ BigInt(0), eo = /* @__PURE__ */ BigInt(1), to = /* @__PURE__ */ BigInt(2);
function no(e) {
	let t = Za.p, n = BigInt(3), r = BigInt(6), i = BigInt(11), a = BigInt(22), o = BigInt(23), s = BigInt(44), c = BigInt(88), l = e * e * e % t, u = l * l * e % t, d = K(K(K(u, n, t) * u % t, n, t) * u % t, to, t) * l % t, f = K(d, i, t) * d % t, p = K(f, a, t) * f % t, m = K(p, s, t) * p % t, h = K(K(K(K(K(K(m, c, t) * m % t, s, t) * p % t, n, t) * u % t, o, t) * f % t, r, t) * l % t, to, t);
	if (!ro.eql(ro.sqr(h), e)) throw Error("Cannot find square root");
	return h;
}
var ro = da(Za.p, { sqrt: no }), io = Xa({
	...Za,
	Fp: ro,
	lowS: !0,
	endo: Qa
}, Ti), ao = {};
function oo(e, ...t) {
	let n = ao[e];
	if (n === void 0) {
		let t = Ti(mi(e));
		n = L(t, t), ao[e] = n;
	}
	return Ti(L(n, ...t));
}
var so = (e) => e.toBytes(!0).slice(1), co = io.Point, lo = (e) => e % to === $a;
function uo(e) {
	let { Fn: t, BASE: n } = co, r = Ba(t, e), i = n.multiply(r);
	return {
		scalar: lo(i.y) ? r : t.neg(r),
		bytes: so(i)
	};
}
function fo(e) {
	let t = ro;
	if (!t.isValidNot0(e)) throw Error("invalid x: Fail if x ≥ p");
	let n = t.create(e * e), r = t.create(n * e + BigInt(7)), i = t.sqrt(r);
	lo(i) || (i = t.neg(i));
	let a = co.fromAffine({
		x: e,
		y: i
	});
	return a.assertValidity(), a;
}
var po = Ni;
function mo(...e) {
	return co.Fn.create(po(oo("BIP0340/challenge", ...e)));
}
function ho(e) {
	return uo(e).bytes;
}
function go(e, t, n = vi(32)) {
	let { Fn: r } = co, i = V("message", e), { bytes: a, scalar: o } = uo(t), s = V("auxRand", n, 32), { bytes: c, scalar: l } = uo(oo("BIP0340/nonce", r.toBytes(o ^ po(oo("BIP0340/aux", s))), a, i)), u = mo(c, a, i), d = /* @__PURE__ */ new Uint8Array(64);
	if (d.set(c, 0), d.set(r.toBytes(r.create(l + u * o)), 32), !_o(d, i, a)) throw Error("sign: Invalid signature produced");
	return d;
}
function _o(e, t, n) {
	let { Fn: r, BASE: i } = co, a = V("signature", e, 64), o = V("message", t), s = V("publicKey", n, 32);
	try {
		let e = fo(po(s)), t = po(a.subarray(0, 32));
		if (!Ri(t, eo, Za.p)) return !1;
		let n = po(a.subarray(32, 64));
		if (!Ri(n, eo, Za.n)) return !1;
		let c = mo(r.toBytes(t), so(e), o), l = i.multiplyUnsafe(n).add(e.multiplyUnsafe(r.neg(c))), { x: u, y: d } = l.toAffine();
		return !(l.is0() || !lo(d) || u !== t);
	} catch {
		return !1;
	}
}
var vo = /* @__PURE__ */ (() => {
	let e = (e = vi(48)) => ma(e, Za.n);
	io.utils.randomSecretKey;
	function t(t) {
		let n = e(t);
		return {
			secretKey: n,
			publicKey: ho(n)
		};
	}
	return {
		keygen: t,
		getPublicKey: ho,
		sign: go,
		verify: _o,
		Point: co,
		utils: {
			randomSecretKey: e,
			randomPrivateKey: e,
			taggedHash: oo,
			lift_x: fo,
			pointToBytes: so,
			numberToBytesBE: Fi,
			bytesToNumberBE: Ni,
			mod: G
		},
		lengths: {
			secretKey: 32,
			publicKey: 32,
			publicKeyHasPrefix: !1,
			signature: 64,
			seed: 48
		}
	};
})(), yo = Ti, bo = 2e4, xo = class {
	servers;
	openSocket;
	handlers = null;
	queue = [];
	stopped = !1;
	constructor(e, t) {
		this.servers = e.map((e) => ({
			url: e,
			socket: null,
			open: !1,
			retryMs: 2e3,
			timer: null
		})), this.openSocket = t;
	}
	start(e) {
		this.handlers = e, this.stopped = !1;
		for (let e of this.servers) this.connect(e);
	}
	broadcast(e) {
		let t = Date.now();
		this.queue = [...this.queue.filter((e) => t - e.at < bo), {
			text: e,
			at: t
		}];
		for (let t of this.servers) t.open && t.socket?.send(e);
	}
	each(e) {
		for (let t of this.servers) {
			let n = t.socket;
			t.open && n && e((e) => n.send(e), t.url);
		}
	}
	phase() {
		return this.servers.some((e) => e.open) ? "live" : this.servers.some((e) => e.socket) ? "connecting" : "offline";
	}
	stop() {
		this.stopped = !0;
		for (let e of this.servers) e.timer && clearTimeout(e.timer), e.socket?.close(1e3, "Bye"), e.socket = null, e.open = !1;
	}
	connect(e) {
		if (this.stopped) return;
		let t;
		try {
			t = this.openSocket(e.url);
		} catch {
			this.later(e);
			return;
		}
		e.socket = t;
		let n = (e) => t.send(e);
		t.addEventListener("open", () => {
			e.open = !0, e.retryMs = 2e3, this.handlers?.opened(e.url, n);
			let t = Date.now();
			for (let e of this.queue) t - e.at < bo && n(e.text);
		}), t.addEventListener("message", (t) => {
			typeof t.data == "string" && this.handlers?.message(e.url, t.data, n);
		}), t.addEventListener("close", () => {
			e.socket === t && (e.socket = null, e.open = !1, this.later(e));
		});
	}
	later(e) {
		this.stopped || (e.timer = setTimeout(() => this.connect(e), e.retryMs), e.retryMs = Math.min(e.retryMs * 2, 6e4));
	}
}, So = 25331, Co = [
	"wss://relay.damus.io",
	"wss://nos.lol",
	"wss://relay.primal.net"
], wo = (e) => [...e].map((e) => e.toString(16).padStart(2, "0")).join("");
function To(e) {
	return wo(yo(new TextEncoder().encode(JSON.stringify([
		0,
		e.pubkey,
		e.created_at,
		e.kind,
		e.tags,
		e.content
	]))));
}
function Eo(e, t, n, r, i) {
	let a = wo(vo.getPublicKey(e)), o = Math.floor(i / 1e3), s = To({
		pubkey: a,
		created_at: o,
		kind: t,
		tags: n,
		content: r
	});
	return {
		id: s,
		pubkey: a,
		created_at: o,
		kind: t,
		tags: n,
		content: r,
		sig: wo(vo.sign(s, e))
	};
}
function Do(e) {
	return typeof e == "object" && !!e && "pubkey" in e && "kind" in e && "tags" in e && "content" in e && typeof e.pubkey == "string" && typeof e.kind == "number" && Array.isArray(e.tags) && typeof e.content == "string";
}
var Oo = class {
	name = "nostr";
	pool;
	secretKey = vo.utils.randomPrivateKey();
	pubkey = wo(vo.getPublicKey(this.secretKey));
	subId = `sc${Math.random().toString(36).slice(2, 10)}`;
	topic = "";
	constructor(e, t) {
		this.pool = new xo(e, t);
	}
	request(e) {
		let t = Math.floor(Date.now() / 1e3) - 60;
		e(JSON.stringify([
			"REQ",
			this.subId,
			{
				kinds: [So],
				"#t": [this.topic],
				since: t
			}
		]));
	}
	start(e, t) {
		this.topic = e, this.pool.start({
			opened: (e, t) => this.request(t),
			message: (e, n) => {
				let r;
				try {
					r = JSON.parse(n);
				} catch {
					return;
				}
				if (!Array.isArray(r) || r[0] !== "EVENT" || r[1] !== this.subId) return;
				let i = r[2];
				Do(i) && i.kind === 25331 && i.pubkey !== this.pubkey && i.tags.some((e) => e[0] === "t" && e[1] === this.topic) && t(i.content);
			}
		});
	}
	retopic(e) {
		this.topic = e, this.pool.each((e) => {
			e(JSON.stringify(["CLOSE", this.subId])), this.request(e);
		});
	}
	send(e) {
		let t = Eo(this.secretKey, So, [["t", this.topic]], e, Date.now());
		this.pool.broadcast(JSON.stringify(["EVENT", t]));
	}
	phase() {
		return this.pool.phase();
	}
	stop() {
		this.pool.stop();
	}
}, ko = ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev"], Ao = 10, jo = 6e4, Mo = (e) => [...crypto.getRandomValues(new Uint8Array(e))].map((e) => "abcdefghijklmnopqrstuvwxyz0123456789"[e % 36]).join("");
function No(e) {
	let t = "";
	for (let n = 0; n < 40; n += 2) t += String.fromCharCode(parseInt(e.slice(n, n + 2), 16));
	return t;
}
var Po = class {
	name = "tracker";
	pool;
	peerId = Mo(20);
	infoHash = "";
	timer = null;
	constructor(e, t) {
		this.pool = new xo(e, t);
	}
	announce(e = {}) {
		return JSON.stringify({
			action: "announce",
			info_hash: this.infoHash,
			peer_id: this.peerId,
			uploaded: 0,
			downloaded: 0,
			numwant: Ao,
			...e
		});
	}
	start(e, t) {
		this.infoHash = No(e), this.pool.start({
			opened: (e, t) => t(this.announce({
				event: "started",
				offers: []
			})),
			message: (e, n) => {
				let r;
				try {
					r = JSON.parse(n);
				} catch {
					return;
				}
				if (typeof r != "object" || !r || !("offer" in r) || !("peer_id" in r) || r.peer_id === this.peerId || !("info_hash" in r) || r.info_hash !== this.infoHash) return;
				let i = r.offer;
				typeof i == "object" && i && "sdp" in i && typeof i.sdp == "string" && t(i.sdp);
			}
		}), this.timer = setInterval(() => this.pool.each((e) => e(this.announce({ offers: [] }))), jo);
	}
	retopic(e) {
		this.infoHash = No(e), this.pool.each((e) => e(this.announce({
			event: "started",
			offers: []
		})));
	}
	send(e) {
		let t = Array.from({ length: Ao }, () => ({
			offer: {
				type: "offer",
				sdp: e
			},
			offer_id: Mo(20)
		}));
		this.pool.broadcast(this.announce({ offers: t }));
	}
	phase() {
		return this.pool.phase();
	}
	stop() {
		this.timer && clearInterval(this.timer), this.pool.stop();
	}
}, Fo = {
	stage: "",
	collection: "",
	hideOthersEditing: !1,
	assignedToMe: !1
}, Io = /* @__PURE__ */ new Set([
	Ce,
	we,
	Te
]);
function Lo(e) {
	let t = e.trim().split(/\s+/).filter(Boolean);
	return t.length === 0 ? "?" : (t.length > 1 ? t[0][0] + t[t.length - 1][0] : t[0][0]).toUpperCase();
}
var Ro = class {
	ports;
	engine = null;
	sync = null;
	branches = null;
	room = null;
	view;
	listeners = /* @__PURE__ */ new Set();
	disposers = [];
	running = Promise.resolve();
	filter = Fo;
	filterTimer = null;
	lastDevelopPhoto = null;
	founding = !1;
	constructor(e) {
		this.ports = e, this.view = {
			mainWindow: e.isMainWindow,
			profile: ke(e.settings),
			room: Ne(e.settings),
			roomId: "",
			phase: "idle",
			problem: "",
			engine: null,
			relayMode: null,
			socketAccess: e.sockets ? "not-allowed" : "unavailable",
			collections: [],
			filter: Fo,
			realtime: Ve(e.settings),
			directAvailable: !!e.createPeer,
			here: e.whereabouts(),
			memberId: "",
			team: [],
			branches: null,
			branchNote: "",
			prefs: this.readPrefs(),
			noteDraft: null,
			selectedNote: "",
			revision: 0
		};
	}
	readPrefs() {
		let e = this.ports.settings;
		return {
			badgeStage: Le(e, Ce),
			badgeAssignee: Le(e, we),
			notesOnPhoto: Le(e, Te)
		};
	}
	namePersonFromProfile(e) {
		let t = ke(this.ports.settings).name;
		t && Le(this.ports.settings, "historyName") && (e ? this.ports.personName() !== t : !this.ports.personName()) && this.ports.setPersonName(t);
	}
	start() {
		this.disposers.push(this.ports.settings.onChange((e) => {
			if (e !== "autoStage" && e !== "trunks") {
				if (Io.has(e)) return this.update({ prefs: this.readPrefs() });
				if (e === "historyName") return this.namePersonFromProfile(!0);
				e === "realtime" ? (this.update({ realtime: Ve(this.ports.settings) }), this.restart()) : this.update({
					profile: ke(this.ports.settings),
					room: Ne(this.ports.settings)
				});
			}
		}), this.ports.onProjectChange(() => this.restart()), this.ports.onWhereaboutsChange(() => this.whereaboutsChanged()), this.ports.onEditStored((e) => void this.sync?.recordEdit(e)), this.ports.onWindowClose?.(() => this.engine?.leaveNow()) ?? (() => {})), this.namePersonFromProfile(!1), this.restart();
	}
	async dispose() {
		for (let e of this.disposers.splice(0)) e();
		this.filterTimer && clearTimeout(this.filterTimer), await this.halt();
	}
	subscribe = (e) => (this.listeners.add(e), () => this.listeners.delete(e));
	getView = () => this.view;
	update(e) {
		this.view = {
			...this.view,
			...e,
			revision: this.view.revision + 1
		};
		for (let e of this.listeners) e();
	}
	refresh = () => {
		let e = this.engine, t = e?.view() ?? null;
		this.update({
			engine: t,
			collections: e ? Nn(e.state) : [],
			memberId: e?.memberId ?? "",
			team: e && t ? [{
				id: e.memberId,
				name: a("You")
			}, ...t.members.map((e) => ({
				id: e.id,
				name: e.name
			}))] : [],
			branches: this.branches?.view() ?? null
		});
		let n = this.filter.collection;
		n && this.engine && Ln(this.engine.state, n) ? this.setFilter({
			...this.filter,
			collection: ""
		}) : this.filterActive() && !this.filterTimer && (this.filterTimer = setTimeout(() => {
			this.filterTimer = null, this.applyFilter();
		}, 500));
	};
	restart() {
		return this.running = this.running.then(async () => {
			await this.halt();
			let e = Ne(this.ports.settings);
			if (!e) return this.update({
				room: null,
				phase: "idle",
				problem: "",
				engine: null
			});
			if (!this.ports.isMainWindow) return this.update({
				room: e,
				phase: "idle"
			});
			let t = this.ports.projectKey();
			if (!t) return this.update({
				room: e,
				phase: "no-project"
			});
			if (e.project && e.project !== t) return this.update({
				room: e,
				phase: "other-project"
			});
			await this.run(e);
		}), this.running;
	}
	async halt() {
		let e = this.sync, t = this.engine, n = this.branches;
		this.sync = null, this.engine = null, this.branches = null, this.room = null, n?.stop(), e?.stop(), await t?.stop(), this.ports.setGridFilter(null);
	}
	async transportFor(e, t, n) {
		if (t.transport === "folder") {
			let r = await this.ports.openFolder(t.folderToken);
			if (typeof r == "string") throw Error(r);
			let i = this.ports.folderPollMs;
			return {
				mode: null,
				make: () => new Sr({
					root: r,
					roomId: e.roomId,
					memberId: n,
					pollMs: i
				})
			};
		}
		let r = this.ports.sockets, i = r ? await r.status(Me(t.relayUrl)) : "unavailable";
		this.update({ socketAccess: i });
		let o = i === "allowed" ? "socket" : "poll";
		if (o === "poll" && !await this.ports.network.hasAccess(t.relayUrl)) throw Error(a("Allow the relay's address first: Safelight hasn't been allowed to reach it."));
		return {
			mode: o,
			make: (r) => new Ir({
				baseUrl: t.relayUrl,
				roomId: e.roomId,
				token: e.relayToken,
				memberId: n,
				mode: o,
				fetch: (e, t) => this.ports.network.fetch(e, t),
				openSocket: (e) => this.ports.openSocket(e),
				cursor: r
			})
		};
	}
	async codeOf(e) {
		if (!e.keychain) return e.code;
		let t = await this.ports.secrets?.get(De), n = t ? _(t) : null;
		if (!n) throw Error(a("The room code kept in this computer's keychain can't be read. Leave the room and join again with its code."));
		return n;
	}
	async run(e) {
		this.update({
			room: e,
			phase: "starting",
			problem: ""
		});
		try {
			await this.ports.keepOnThisComputer().catch((e) => {
				let t = e instanceof Error ? e.message : String(e);
				throw Error(a("Safelight couldn't keep this project's catalogue on this computer, so the room didn't start: {why}", { why: t }));
			});
			let t = await b(await this.codeOf(e)), n = Fe(this.ports.settings, t.roomId), r = await this.transportFor(t, e, n), i = {
				mode: r.mode,
				make: this.withDirect(r.make, t, n)
			}, o = null, s = null, c = new nr({
				room: t,
				memberId: n,
				name: () => ke(this.ports.settings).name || "Someone",
				transport: i.make,
				store: this.ports.localStore,
				appVersion: this.ports.appVersion,
				onApplied: (e, t) => o?.applied(e, t),
				onLoaded: () => o?.recordOfflineChanges(),
				onParcel: (e, t) => s?.onParcel(e, t)
			}), l = new at({
				catalog: this.ports.catalog,
				engine: c,
				stepLabel: (e) => `Studio Collab: ${Ot(e.map((e) => c.nameOf(e))) || "the team"}`,
				undoLabel: (e) => e.length === 1 ? `${c.nameOf(e[0])}'s changes` : "changes from the team",
				autoStage: () => Ie(this.ports.settings)
			});
			o = l;
			let u = this.ports.git;
			u && (s = new jn({
				git: u,
				engine: c,
				trunk: {
					get: () => Re(this.ports.settings, t.roomId),
					set: (e) => ze(this.ports.settings, t.roomId, e)
				},
				pause: () => l.pause(),
				resume: () => l.resume(),
				onChange: this.refresh,
				founding: this.founding
			})), this.engine = c, this.sync = o, this.branches = s, this.room = t, this.update({ roomId: t.roomId }), c.subscribe(this.refresh), o.subscribe(this.refresh), this.update({ relayMode: i.mode }), await s?.prepare(), await c.start(), await s?.start(), await o.begin();
			let d = c.caughtUp();
			d && this.ports.notify?.(kt(d.authors.map((e) => c.nameOf(e)), d.photos)), this.whereaboutsChanged(), this.founding = !1, this.update({ phase: "running" }), this.refresh();
		} catch (e) {
			await this.halt(), this.update({
				phase: "problem",
				problem: e instanceof Error ? e.message : String(e)
			});
		}
	}
	withDirect(e, t, n) {
		let r = this.ports.createPeer;
		if (!r) return e;
		let i = Ve(this.ports.settings), a = [...this.ports.iceServers ?? Gr];
		i.turn && a.push({
			urls: i.turn.url,
			username: i.turn.username,
			credential: i.turn.credential
		});
		let o = (e) => this.ports.openSocket(e);
		return (s) => new $r({
			durable: e(s),
			room: t,
			memberId: n,
			createPeer: r,
			iceServers: a,
			publicBuses: i.publicSignalling ? [new Oo(Co, o), new Po(ko, o)] : [],
			mesh: this.ports.meshTiming
		});
	}
	setRealtime(e) {
		He(this.ports.settings, e);
	}
	whereaboutsChanged() {
		let e = this.ports.whereabouts();
		this.update({ here: e });
		let t = this.engine, n = this.sync;
		if (!t || !n) return;
		let r = e.photoId ? n.keyFor(e.photoId) ?? "" : "";
		t.setPresence({
			role: ke(this.ports.settings).role,
			module: e.module,
			photo: r,
			editing: !!e.developPhotoId && e.developPhotoId === e.photoId
		}), e.developPhotoId !== this.lastDevelopPhoto && (this.lastDevelopPhoto = e.developPhotoId, n.flushDeferred());
	}
	setProfile(e) {
		Ae(this.ports.settings, e), this.update({ profile: ke(this.ports.settings) }), this.namePersonFromProfile(!0), this.whereaboutsChanged();
	}
	async createRoom(e) {
		let t = g();
		this.founding = !0;
		try {
			await this.joinRoom(t, e);
		} catch (e) {
			throw this.founding = !1, e;
		}
		return t;
	}
	async joinRoom(e, t) {
		let n = _(e);
		if (!n) throw Error(a("That isn't a room code: it starts with slc1- and is 48 characters long."));
		let r = this.ports.projectKey();
		if (!r) throw Error(a("Open the shoot's folder first: the room follows the project it was joined in."));
		let i = this.ports.secrets, o = !!i && await i.available();
		i && o && await i.set(De, n), Pe(this.ports.settings, {
			code: o ? "" : n,
			keychain: o,
			project: r,
			...t
		}), await this.restart();
	}
	async leaveRoom() {
		let e = this.room, t = Ne(this.ports.settings);
		Pe(this.ports.settings, null), t?.keychain && await this.ports.secrets?.delete(De), await this.restart(), e && await this.ports.localStore.remove(e.roomId);
	}
	async useOpenProject() {
		let e = Ne(this.ports.settings), t = this.ports.projectKey();
		e && t && (Pe(this.ports.settings, {
			...e,
			project: t
		}), await this.restart());
	}
	pickFolder() {
		return this.ports.pickFolder(null);
	}
	autoStage() {
		return Ie(this.ports.settings);
	}
	setAutoStage(e) {
		this.ports.settings.set(ye, e), this.update({});
	}
	async copyCode() {
		let e = Ne(this.ports.settings);
		e && await this.ports.copyText(await this.codeOf(e));
	}
	async allowRelay(e) {
		return this.ports.network.requestAccess(e);
	}
	async allowLiveConnection(e) {
		let t = this.ports.sockets;
		if (!t) return "unavailable";
		let n;
		try {
			n = await t.requestAccess(Me(e));
		} catch (e) {
			return this.update({ problem: e instanceof Error ? e.message : String(e) }), "not-allowed";
		}
		return this.update({ socketAccess: n }), n === "allowed" && await this.restart(), n;
	}
	photoInfo(e) {
		let t = this.sync, n = this.engine;
		if (!t || !n) return null;
		let r = t.keyFor(e), i = n.view().members, o = i.filter((e) => e.fresh && r && e.photo === r), s = t.deferred.has(e), c = s ? t.editAuthor(e) : void 0, l = It(t.value(e, "assignee"));
		return {
			assignee: l,
			assigneeName: l ? l === n.memberId ? "you" : n.nameOf(l) : "",
			stage: t.stageOf(e),
			editedBy: o.filter((e) => e.editing).map((e) => e.name),
			viewedBy: o.filter((e) => !e.editing).map((e) => e.name),
			waitingEdit: s,
			waitingEditBy: i.find((e) => e.id === c)?.name ?? a("Someone"),
			tooBig: t.oversized.has(e),
			collections: Nn(n.state).filter((n) => zn(t, e, n.id)).map((e) => e.id)
		};
	}
	nameOf(e) {
		let t = this.engine;
		return t ? e === t.memberId ? a("You") : t.nameOf(e) : a("Someone");
	}
	photoNameFor(e) {
		return Ct(e);
	}
	assign(e, t, n) {
		let r = this.sync;
		r?.recordFor(e, (e, i) => Ft(e, t, n, r.stageOf(i)));
	}
	stageBadge(e) {
		return this.sync && this.view.phase === "running" ? this.sync.stageOf(e) : null;
	}
	assigneeBadge(e) {
		let t = this.sync, n = this.engine;
		if (!t || !n || this.view.phase !== "running") return "";
		let r = It(t.value(e, "assignee"));
		return r ? r === n.memberId ? "you" : n.nameOf(r) : "";
	}
	notesFor(e) {
		let t = this.sync;
		if (!t) return [];
		let n = t.photoAuthors(e, "n/");
		return Yt(t.photoFields(e, "n/"), (e) => n[e]);
	}
	startNote(e) {
		this.update({
			noteDraft: {
				photoId: e,
				x: -1,
				y: -1
			},
			selectedNote: ""
		});
	}
	placeNote(e, t) {
		let n = this.view.noteDraft;
		n && this.update({ noteDraft: {
			...n,
			x: e,
			y: t
		} });
	}
	cancelNote() {
		this.view.noteDraft && this.update({ noteDraft: null });
	}
	postNote(e) {
		let t = this.view.noteDraft, n = this.engine;
		if (!t || t.x < 0 || !n || !e.trim()) return;
		let r = "";
		this.sync?.recordFor([t.photoId], (i) => {
			let { id: a, change: o } = Xt(i, {
				x: t.x,
				y: t.y,
				text: e
			}, n.memberId, Date.now());
			return r = a, [o];
		}), this.update({
			noteDraft: null,
			selectedNote: r
		});
	}
	selectNote(e) {
		this.update({ selectedNote: this.view.selectedNote === e ? "" : e });
	}
	replyToNote(e, t, n) {
		let r = this.engine;
		r && n.trim() && this.sync?.recordFor([e], (e) => [Zt(e, t, n, r.memberId, Date.now())]);
	}
	resolveNote(e, t, n) {
		this.sync?.recordFor([e], (e) => [Qt(e, t, n)]);
	}
	deleteNote(e, t) {
		let n = this.notesFor(e).find((e) => e.id === t);
		n && this.sync?.recordFor([e], (e) => $t(e, n)), this.view.selectedNote === t && this.update({ selectedNote: "" });
	}
	activity(e) {
		let t = this.engine;
		if (!t) return [];
		let n = new Map(Nn(t.state).map((e) => [e.id, e.name])), r = {
			me: t.memberId,
			nameOf: (e) => t.nameOf(e),
			collectionName: (e) => n.get(e),
			branchName: (e) => {
				let n = t.state.value(e, "name");
				return typeof n == "string" ? n : void 0;
			}
		}, i = [];
		for (let n of bt(t.activity())) {
			if (i.length >= e) break;
			let t = At(n, r);
			t.what && i.push({
				...t,
				key: `${n.by}/${n.seq}`,
				at: n.at
			});
		}
		return i;
	}
	photoIdFor(e) {
		return this.sync?.photoIdFor(e);
	}
	photoIdsFor(e) {
		let t = this.sync;
		return t ? e.flatMap((e) => t.photoIdFor(e) ?? []) : [];
	}
	openPhotos(e) {
		let t = this.photoIdsFor(e);
		t.length === 1 ? this.ports.openPhoto(t[0]) : t.length > 1 && this.ports.selectPhotos(t);
	}
	openPhoto(e) {
		let t = this.sync?.photoIdFor(e);
		t && this.ports.openPhoto(t);
	}
	async branch(e, t) {
		let n = this.branches;
		if (!n) return !1;
		this.update({ branchNote: "" });
		let r = !1;
		try {
			let i = await e(n);
			t && this.update({ branchNote: t(i) }), r = !0;
		} catch (e) {
			this.update({ branchNote: rn(e) });
		}
		return this.refresh(), r;
	}
	followCurrentBranch = () => this.branch((e) => e.followCurrent());
	startHistory = () => this.branch((e) => e.startHistory());
	shareBranch = (e) => this.branch((t) => t.share(e), ({ saved: t }) => t ? a("Shared {name}, with your unsaved changes to {count} photos saved first.", {
		name: e,
		count: t
	}) : a("Shared {name} as last saved.", { name: e }));
	updateBranch = (e, t) => this.branch((t) => t.update(e), (e) => e ? a("Saved and shared your changes to {count} photos on {name}.", {
		name: t,
		count: e
	}) : a("{name} was already up to date.", { name: t }));
	unshareBranch = (e) => this.branch(async (t) => t.unshare(e));
	fetchBranch = (e) => this.branch((t) => t.fetch(e));
	tryBranch = (e) => this.branch((t) => t.tryBranch(e));
	newBranch = (e) => this.branch((t) => t.newBranch(e.trim()));
	saveBranch = (e) => this.branch((t) => t.save(e.trim()), () => a("Saved to the branch."));
	backToRoom = () => this.branch((e) => e.backToRoom());
	mergeBranch = (e) => this.branch((t) => t.merge(e), (e) => {
		let t = [e.kind === "up-to-date" ? a("Nothing to merge: you have all of it.") : a("Merged: {count} photos changed.", { count: e.restored.length })];
		return e.conflicts.length && t.push(a("{count} settings changed on both sides kept the newer change.", { count: e.conflicts.length })), e.notInCatalogue.length && t.push(a("{count} photos aren't in this catalogue under the same id and stayed as they were.", { count: e.notInCatalogue.length })), t.join(" ");
	});
	setStage(e, t) {
		this.sync?.setStage(e, t);
	}
	markExported(e) {
		this.sync?.markExported(e);
	}
	applyWaitingEdit(e) {
		return this.sync?.applyEdit(e) ?? Promise.resolve();
	}
	createCollection(e) {
		return this.engine && e.trim() ? Pn(this.engine, e) : null;
	}
	renameCollection(e, t) {
		this.engine && t.trim() && Fn(this.engine, e, t);
	}
	deleteCollection(e) {
		this.engine && In(this.engine, e), this.filter.collection === e && this.setFilter({
			...this.filter,
			collection: ""
		});
	}
	setInCollection(e, t, n) {
		this.engine && this.sync && Rn(this.sync, this.engine, e, t, n);
	}
	setFilter(e) {
		this.filter = e, this.update({ filter: e }), this.applyFilter();
	}
	filterActive() {
		return !!(this.filter.stage || this.filter.collection || this.filter.hideOthersEditing || this.filter.assignedToMe);
	}
	applyFilter() {
		let e = this.sync, t = this.engine;
		if (!e || !t || !this.filterActive()) {
			this.ports.setGridFilter(null);
			return;
		}
		let { stage: n, collection: r, hideOthersEditing: i, assignedToMe: a } = this.filter, o = new Set(t.view().members.filter((e) => e.fresh && e.editing).map((e) => e.photo)), s = t.memberId;
		this.ports.setGridFilter((t) => !(a && It(e.value(t, "assignee")) !== s || n && e.stageOf(t) !== n || r && !zn(e, t, r) || i && o.has(e.keyFor(t) ?? "")));
	}
}, zo = "studio-collab", Bo = "rooms";
function Vo(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
function Ho(e) {
	return typeof e == "object" && !!e && "state" in e && "cursor" in e && "outbox" in e && "seq" in e && "clock" in e && typeof e.cursor == "number" && Array.isArray(e.outbox) && typeof e.seq == "number" && typeof e.clock == "number";
}
function Uo(e = indexedDB) {
	let t = null, n = () => {
		if (!t) {
			let n = e.open(zo, 1);
			n.onupgradeneeded = () => n.result.createObjectStore(Bo), t = Vo(n);
		}
		return t;
	}, r = async (e) => (await n()).transaction(Bo, e).objectStore(Bo);
	return {
		async load(e) {
			let t = await Vo((await r("readonly")).get(e));
			return Ho(t) ? t : null;
		},
		async save(e, t) {
			await Vo((await r("readwrite")).put(t, e));
		},
		async remove(e) {
			await Vo((await r("readwrite")).delete(e));
		}
	};
}
//#endregion
//#region src/transport/folder-like.ts
var Wo = (e) => e instanceof Error && (e.name === "NotFoundError" || /ENOENT|not found|no such file/i.test(e.message));
function Go(e) {
	return {
		async list() {
			let t = [];
			for await (let n of e.values()) t.push({
				name: n.name,
				kind: n.kind
			});
			return t;
		},
		async folder(t, n) {
			return !n && !(await this.list()).some((e) => e.name === t && e.kind === "directory") ? null : Go(await e.getDirectoryHandle(t, { create: n }));
		},
		async readText(t) {
			try {
				return await (await (await e.getFileHandle(t)).getFile()).text();
			} catch (e) {
				if (Wo(e)) return null;
				throw e;
			}
		},
		async writeText(t, n) {
			let r = await (await e.getFileHandle(t, { create: !0 })).createWritable();
			await r.write(n), await r.close();
		},
		async writeLines(t, n) {
			let r = await (await e.getFileHandle(t, { create: !0 })).createWritable();
			try {
				for await (let e of n) await r.write(`${e}\n`);
			} finally {
				await r.close();
			}
		},
		async size(t) {
			try {
				return (await (await e.getFileHandle(t)).getFile()).size;
			} catch (e) {
				if (Wo(e)) return null;
				throw e;
			}
		},
		async remove(t) {
			try {
				await e.removeEntry(t);
			} catch (e) {
				if (!Wo(e)) throw e;
			}
		}
	};
}
//#endregion
//#region src/realtime/rtc-adapter.ts
function Ko(e) {
	return typeof e == "object" && !!e && "send" in e && "close" in e && "addEventListener" in e && "readyState" in e && typeof e.send == "function" && typeof e.addEventListener == "function";
}
function qo(e) {
	return {
		get readyState() {
			return e.readyState;
		},
		get bufferedAmount() {
			return e.bufferedAmount;
		},
		send: (t) => e.send(t),
		close: () => e.close(),
		on: (t, n) => e.addEventListener(t, () => n()),
		onMessage: (t) => e.addEventListener("message", (e) => t("data" in e ? e.data : void 0))
	};
}
function Jo(e) {
	return {
		get localDescription() {
			return e.localDescription;
		},
		get iceGatheringState() {
			return e.iceGatheringState;
		},
		get connectionState() {
			return e.connectionState;
		},
		createDataChannel: (t, n) => qo(e.createDataChannel(t, n)),
		createOffer: () => e.createOffer(),
		createAnswer: () => e.createAnswer(),
		setLocalDescription: (t) => e.setLocalDescription(t),
		setRemoteDescription: (t) => e.setRemoteDescription(t),
		close: () => e.close(),
		on: (t, n) => e.addEventListener(t, () => n()),
		onChannel: (t) => e.addEventListener("datachannel", (e) => {
			let n = "channel" in e ? e.channel : null;
			Ko(n) && t(qo(n));
		})
	};
}
//#endregion
//#region src/app/host-ports.ts
var Yo = "1.2.1", Xo = `${k}.filter`, Zo = `${k}-room`, Qo = {
	gone: "The room's folder isn't there: its drive or share may not be connected.",
	unwritable: "Safelight can't write into the room's folder.",
	unknown: "Safelight doesn't know the room's folder any more. Choose it again."
};
function $o(e, t) {
	let { useCatalogStore: n, useUIStore: r, useProjectStore: i } = e.stores, o = () => {
		let e = r.getState(), t = n.getState(), i = e.activeModule === "develop" || e.detached.has("develop") ? t.activePhotoId : null, a = [...t.selectedIds];
		return {
			module: e.activeModule,
			developPhotoId: i,
			photoId: i ?? a[0] ?? t.activePhotoId,
			selectedIds: a
		};
	};
	return {
		settings: {
			get: (t, n) => e.settings.get(t, n),
			set: (t, n) => e.settings.set(t, n),
			onChange: (t) => e.settings.onChange((e) => t(e))
		},
		catalog: {
			photos: () => n.getState().photos,
			onPhotosChange: (e) => n.subscribe((t, n) => {
				t.photos !== n.photos && e();
			}),
			setRating: (e, t) => n.getState().setRating(e, t),
			setFlag: (e, t) => n.getState().setFlag(e, t),
			setColorLabel: (e, t) => n.getState().setColorLabel(e, t),
			addKeyword: (e, t) => n.getState().addKeyword(e, t),
			removeKeyword: (e, t) => n.getState().removeKeyword(e, t),
			getEditState: (t) => e.catalog.getEditState(t),
			putEditState: (t) => e.catalog.putEditState(t),
			getLook: (t) => e.catalog.getLook(t),
			editingPhotoId: () => o().developPhotoId,
			editedAt: (t) => e.catalog.editedAt(t),
			groupUndo: (t, n) => e.catalog.groupUndo(t, n),
			bagDefault: (t) => e.params.get(t)?.default,
			isComputed: (t) => e.params.get(t)?.computed === !0
		},
		whereabouts: o,
		onWhereaboutsChange: (e) => {
			let t = r.subscribe((t, n) => {
				(t.activeModule !== n.activeModule || t.detached !== n.detached) && e();
			}), i = n.subscribe((t, n) => {
				(t.activePhotoId !== n.activePhotoId || t.selectedIds !== n.selectedIds) && e();
			});
			return () => {
				t(), i();
			};
		},
		projectKey: () => {
			let { root: t, name: n } = i.getState();
			return t ? e.project.pathOf(t) ?? n : "";
		},
		onProjectChange: (e) => i.subscribe((t, n) => {
			t.root !== n.root && e();
		}),
		pickFolder: async (t) => {
			let n = await e.project.pickKeptDirectory(Zo, t);
			return n ? {
				token: n.token,
				label: e.project.pathOf(n.folder) ?? n.folder.name
			} : null;
		},
		openFolder: async (t) => {
			let n = await e.project.openKeptDirectory(t);
			return "folder" in n ? Go(n.folder) : a(Qo[n.problem]);
		},
		network: {
			requestAccess: (t) => e.network.requestAccess(t),
			hasAccess: (t) => e.network.hasAccess(t),
			fetch: (t, n) => e.network.fetch(t, n)
		},
		sockets: {
			requestAccess: (t) => e.sockets.requestAccess(t),
			status: (t) => e.sockets.status(t)
		},
		secrets: {
			available: () => e.secrets.available(),
			get: (t) => e.secrets.get(t),
			set: (t, n) => e.secrets.set(t, n),
			delete: (t) => e.secrets.delete(t)
		},
		openSocket: (e) => new WebSocket(e),
		createPeer: typeof RTCPeerConnection == "function" ? (e) => Jo(new RTCPeerConnection(e)) : null,
		localStore: Uo(),
		onEditStored: (n) => {
			t.add(n);
			let r = e.events.onBroadcast((e) => {
				e.type === "edit-update" && e.payload.photoId && n(e.payload.photoId);
			});
			return () => {
				t.delete(n), r();
			};
		},
		setGridFilter: (t) => e.registerGridFilter({
			id: Xo,
			test: (e) => !t || t(e.id),
			reads: []
		}),
		copyText: (e) => navigator.clipboard.writeText(e),
		git: e.git ?? null,
		selectPhotos: (e) => {
			let t = n.getState();
			t.selectAll(e), t.setActivePhoto(e[0] ?? null);
		},
		openPhoto: (e) => {
			let t = n.getState();
			t.select(e), t.setActivePhoto(e);
		},
		keepOnThisComputer: () => e.project.keepOnThisComputer(),
		personName: () => e.stores.useSettings.getState().personName,
		setPersonName: (t) => e.appSettings.update({ personName: t }),
		notify: (t) => void e.ui.notify({
			message: t,
			tone: "info",
			project: !0
		}),
		appVersion: Yo,
		isMainWindow: e.navigation.ownModule() === null,
		onWindowClose: (e) => (window.addEventListener("beforeunload", e), () => window.removeEventListener("beforeunload", e))
	};
}
//#endregion
//#region src/rt.ts
var X, Z, Q, $;
function es(e, t, n, r) {
	X = e, Z = t, Q = n, $ = r;
}
//#endregion
//#region src/ui/format.ts
var ts = {
	shooter: "Shooter",
	culler: "Culler",
	editor: "Editor",
	exporter: "Exporter"
}, ns = {
	shot: "Shot",
	culled: "Culled",
	edited: "Edited",
	exported: "Exported"
}, rs = {
	shot: "Only shot",
	culled: "Only culled",
	edited: "Only edited",
	exported: "Only exported"
}, is = {
	shot: "Sh",
	culled: "Cu",
	edited: "Ed",
	exported: "Ex"
}, as = {
	culling: "culling",
	editing: "editing",
	export: "export"
};
function os(e, t) {
	if (e === null) return a("not yet");
	let n = Math.max(0, Math.round((t - e) / 1e3));
	if (n < 5) return a("just now");
	if (n < 90) return a("{seconds} s ago", { seconds: n });
	let r = Math.floor(n / 60);
	return r < 90 ? a("{minutes} min ago", { minutes: r }) : a("{hours} h ago", { hours: Math.floor(r / 60) });
}
function ss(e) {
	let t = Math.round(e / 6e4);
	return t < 90 ? a("{minutes} min", { minutes: t }) : a("{hours} h", { hours: Math.round(t / 60) });
}
function cs(e) {
	return e.link === "direct" ? e.rttMs === null ? a("direct") : a("direct, {ms} ms", { ms: e.rttMs }) : e.link === "relay" ? e.connecting ? a("relay (connecting directly…)") : a("relay") : e.connecting ? a("via folder, slower (connecting directly…)") : a("via folder, slower");
}
function ls(e) {
	let t = { name: e.name };
	if (e.link === "direct") return a("Connected directly to {name}: changes arrive at once.", t);
	let n = e.link === "relay";
	return e.connecting ? a(n ? "Trying to connect directly to {name}. Until then, changes go through the relay, which is slower." : "Trying to connect directly to {name}. Until then, changes go through the shared folder, which is slower.", t) : e.directFailed ? a(n ? "Couldn't connect directly to {name}: a firewall or the network between you may block it. Changes go through the relay, which is slower, and it keeps trying. A TURN server in the settings can get through such networks." : "Couldn't connect directly to {name}: a firewall or the network between you may block it. Changes go through the shared folder, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.", t) : a(n ? "Not connected directly to {name}: changes go through the relay, which is slower." : "Not connected directly to {name}: changes go through the shared folder, which is slower.", t);
}
function us(e) {
	let t = {
		branch: e.branch ?? a("an older snapshot"),
		trunk: e.trunk
	};
	return e.pausedBy === "elsewhere" ? {
		text: a("Another program moved this shoot to {branch}: changes here and the room's wait until you go back.", t),
		title: a("This window didn't switch it: another program moved its project history. Back to the room switches to {trunk}, and the room's changes are written over what this shows.", t)
	} : e.pausedBy === "launch" ? {
		text: a("On {branch}, not the room's branch: changes here and the room's wait until you go back.", t),
		title: a("The shoot opened on {branch}. Back to the room switches to {trunk}, and the room's changes are written over what this shows.", t)
	} : {
		text: a("On {branch}: your changes stay on it, and the room's wait until you go back.", t),
		title: a("Back to the room switches to {trunk}, and the room's changes are written over what this shows.", t)
	};
}
function ds(e, t, n) {
	let r = e.replies.at(-1), i = e.replies.length, o = r ? `${i > 1 ? `${a("{count} replies", { count: i })} · ` : ""}${t(r.by)}: ${r.text}` : "", s = e.done ? e.resolvedBy ? a("{name} resolved it", { name: t(e.resolvedBy) }) : a("Resolved") : "";
	return {
		detail: [
			`${t(e.by)}, ${os(e.at, n)}`,
			o,
			s
		].filter(Boolean).join(" · "),
		title: [
			e.text,
			...e.replies.map((e) => `${t(e.by)}: ${e.text}`),
			s
		].filter(Boolean).join("\n")
	};
}
function fs(e, t, n, r) {
	return r === null ? e === "library" ? a(n === "culler" || n === "" ? "culling" : "browsing") : e === "develop" ? a("looking at") : e ? a("in {module}", { module: e }) : a("here") : t ? a("editing {photo}", { photo: r }) : e === "library" ? a(n === "culler" || n === "" ? "culling {photo}" : "browsing {photo}", { photo: r }) : e === "develop" ? a("looking at {photo}", { photo: r }) : e ? a("in {module} {photo}", {
		module: e,
		photo: r
	}) : a("here {photo}", { photo: r });
}
//#endregion
//#region src/ui/Badges.tsx
function ps(e, t) {
	return X.useSyncExternalStore(Q.subscribe, () => t(e));
}
function ms(e) {
	let t = Q.getView().prefs.badgeStage ? Q.stageBadge(e) : null;
	return t && t !== "shot" ? t : "";
}
function hs(e) {
	return Q.getView().prefs.badgeAssignee ? Q.assigneeBadge(e) : "";
}
function gs({ photo: e }) {
	let t = ps(e.id, ms), n = o(), { ThumbnailBadge: r } = $.components;
	return t ? /* @__PURE__ */ X.createElement(r, {
		title: n("Stage: {stage}", { stage: n(ns[t]) }),
		short: n(is[t])
	}, n(ns[t])) : null;
}
function _s({ photo: e }) {
	let t = ps(e.id, hs), n = X.useSyncExternalStore(Q.subscribe, () => t === "you" ? Q.getView().profile.name : ""), r = o(), { ThumbnailBadge: i } = $.components;
	if (!t) return null;
	let a = Lo(t === "you" ? n || r("You") : t);
	return /* @__PURE__ */ X.createElement(i, {
		title: t === "you" ? r("Assigned to you") : r("Assigned to {name}", { name: t }),
		short: a.length > 1 ? a[0] : void 0
	}, a);
}
//#endregion
//#region src/ui/Setup.tsx
function vs() {
	let { Button: e, Field: t, SegmentedControl: n, Stack: r, Text: i, TextInput: a } = Z, s = o(), [c, l] = X.useState("create"), [u, d] = X.useState("folder"), [f, p] = X.useState(""), [m, h] = X.useState(null), [g, _] = X.useState(""), [v, y] = X.useState(!1), [b, x] = X.useState(!1), [S, C] = X.useState(""), w = je(g), T = u === "folder" ? m && {
		transport: "folder",
		folderToken: m.token,
		folderLabel: m.label
	} : w && v ? {
		transport: "relay",
		relayUrl: w
	} : null, E = async (e) => {
		x(!0), C("");
		try {
			await e();
		} catch (e) {
			C(e instanceof Error ? e.message : String(e));
		} finally {
			x(!1);
		}
	}, D = () => E(async () => {
		T && (c === "create" ? await Q.createRoom(T) : await Q.joinRoom(f, T));
	});
	return /* @__PURE__ */ X.createElement(r, { gap: 10 }, /* @__PURE__ */ X.createElement(n, {
		value: c,
		onChange: (e) => l(e === "join" ? "join" : "create"),
		options: [{
			value: "create",
			label: s("Create a room")
		}, {
			value: "join",
			label: s("Join a room")
		}]
	}), c === "join" && /* @__PURE__ */ X.createElement(t, { label: s("Room code") }, /* @__PURE__ */ X.createElement(a, {
		value: f,
		onChange: p,
		placeholder: "slc1-…",
		"aria-label": s("Room code"),
		title: s("Ask whoever made the room for its code.")
	})), /* @__PURE__ */ X.createElement(t, { label: s("Shared through") }, /* @__PURE__ */ X.createElement(n, {
		value: u,
		onChange: (e) => d(e === "relay" ? "relay" : "folder"),
		options: [{
			value: "folder",
			label: s("Shared folder")
		}, {
			value: "relay",
			label: s("Relay")
		}]
	})), u === "folder" ? /* @__PURE__ */ X.createElement(t, { label: s("Folder") }, /* @__PURE__ */ X.createElement(e, {
		full: !0,
		title: s("A folder Google Drive, OneDrive, Dropbox, Syncthing or your NAS keeps the same on every computer. Everyone picks their own copy of it. It keeps the room's record; teammates also connect directly, so changes usually arrive at once."),
		onClick: () => void E(async () => h(await Q.pickFolder() ?? m))
	}, m ? m.label : s("Choose folder…"))) : /* @__PURE__ */ X.createElement(t, { label: s("Relay address") }, /* @__PURE__ */ X.createElement(r, { gap: 6 }, /* @__PURE__ */ X.createElement(a, {
		value: g,
		onChange: (e) => {
			_(e), y(!1);
		},
		placeholder: "https://relay.your-studio.com",
		"aria-label": s("Relay address"),
		title: s("The relay your studio runs (see the extension's README). Changes arrive within a second or two.")
	}), /* @__PURE__ */ X.createElement(e, {
		disabled: !w || b,
		onClick: () => void E(async () => {
			w && y(await Q.allowRelay(w));
		})
	}, s(v ? "Address allowed" : "Allow address")), g && !w && /* @__PURE__ */ X.createElement(i, {
		size: "xs",
		tone: "danger"
	}, s("The address must start with https://")))), /* @__PURE__ */ X.createElement(e, {
		variant: "primary",
		full: !0,
		disabled: !T || b || c === "join" && !f.trim(),
		title: s("Everyone may open the same shoot folder. Each computer keeps its own catalogue and project history for it, so only the photos are shared and the room carries the team's changes. Safelight copies what the project's catalogue holds to this computer first."),
		onClick: () => void D()
	}, s(c === "create" ? "Create room" : "Join room")), S && /* @__PURE__ */ X.createElement(i, { tone: "danger" }, S));
}
//#endregion
//#region src/ui/Activity.tsx
var ys = 12;
function bs({ label: e, detail: t }) {
	let { Text: n } = Z;
	return /* @__PURE__ */ X.createElement("li", {
		title: e,
		style: {
			listStyle: "none",
			display: "flex",
			alignItems: "center",
			gap: 8,
			padding: "4px 8px",
			minWidth: 0
		}
	}, /* @__PURE__ */ X.createElement("span", { style: {
		flex: 1,
		minWidth: 0,
		display: "flex"
	} }, /* @__PURE__ */ X.createElement(n, {
		size: "xs",
		tone: "secondary",
		truncate: !0
	}, e)), /* @__PURE__ */ X.createElement(n, {
		size: "xs",
		tone: "muted"
	}, t));
}
function xs({ now: e }) {
	let { Button: t, List: n, ListRow: r, Section: i, Stack: a, Text: s } = Z, c = o(), [l, u] = X.useState(ys), d = Q.activity(l + 1);
	return /* @__PURE__ */ X.createElement(i, { title: c("Activity") }, d.length === 0 ? /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "muted"
	}, c("No changes yet.")) : /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement(n, { ariaLabel: c("Activity") }, d.slice(0, l).map((t) => {
		let n = t.where ? c("{where}: {who} {what}", {
			where: t.where,
			who: t.who,
			what: t.what
		}) : c("{who} {what}", {
			who: t.who,
			what: t.what
		}), i = Q.photoIdsFor(t.photos).length;
		return i === 0 ? /* @__PURE__ */ X.createElement(bs, {
			key: t.key,
			label: n,
			detail: os(t.at, e)
		}) : /* @__PURE__ */ X.createElement(r, {
			key: t.key,
			label: n,
			detail: os(t.at, e),
			title: c(i === 1 ? "{line}. Click to open the photo." : "{line}. Click to select them.", { line: n }),
			onClick: () => Q.openPhotos(t.photos)
		});
	})), d.length > l && /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "ghost",
		onClick: () => u(l + 24)
	}, c("Show more"))));
}
//#endregion
//#region src/ui/Branches.tsx
function Ss(e) {
	if (e.mine) return e.merged ? a("yours, merged") : a("yours");
	let t = { name: e.ownerName };
	return e.state === "asking" ? a("{name}, asking…", t) : e.state === "receiving" ? a("{name}, receiving…", t) : e.state === "failed" ? a("{name}, couldn't get it", t) : e.merged ? a("{name}, merged", t) : e.ownerName;
}
function Cs(e, t, n) {
	let r = {
		name: e.name,
		owner: e.ownerName,
		branch: t ?? ""
	};
	return a(n ? t ? "Merge {name} from {owner} into {branch}?" : "Merge {name} from {owner} into the branch you're on?" : t ? "Merge {name} from {owner} into {branch}? What it changes reaches the room as your changes." : "Merge {name} from {owner} into the branch you're on? What it changes reaches the room as your changes.", r);
}
function ws({ view: e }) {
	let { Button: t, List: n, ListRow: r, Row: i, Section: a, Select: s, Stack: c, Text: l, TextInput: u } = Z, d = o(), [f, p] = X.useState(""), [m, h] = X.useState(""), g = e.branches;
	if (!g?.available) return null;
	let _ = g.shared.some((e) => e.state === "asking" || e.state === "receiving"), v = !!g.working || _, y = cn(g.readOnly), b = v || !!y, x = (e) => y || e, S = g.local.filter((e) => !e.shared && e.name !== g.trunk).map((e) => e.name), C = S.includes(f) ? f : S[0] ?? "", w = g.paused ? us(g) : null;
	return /* @__PURE__ */ X.createElement(a, { title: d("Branches") }, /* @__PURE__ */ X.createElement(c, { gap: 6 }, g.initialized ? /* @__PURE__ */ X.createElement(X.Fragment, null, g.trunkMissing ? /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "warning"
	}, d("The room's branch, {trunk}, isn't in this history any more.", { trunk: g.trunk })), g.branch && /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: v,
		title: d("Let the room follow {branch}; the room's changes are written over what it shows", { branch: g.branch }),
		onClick: () => void Q.followCurrentBranch()
	}, d("Follow {branch}", { branch: g.branch }))) : w ? /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "secondary",
		title: w.title
	}, w.text) : /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "secondary"
	}, d("On {branch}, the branch the room follows.", { branch: g.branch ?? g.trunk })), g.paused && !g.trunkMissing && /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: b,
		title: x(d("Commit the look on this branch")),
		onClick: () => void Q.saveBranch("")
	}, d("Save")), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "primary",
		disabled: b || !g.trunk,
		title: x(d("Switch back to {trunk}; the room's changes are written over what this branch shows", { trunk: g.trunk })),
		onClick: () => void Q.backToRoom()
	}, d("Back to the room"))), g.shared.length > 0 && /* @__PURE__ */ X.createElement(n, { ariaLabel: d("Shared branches") }, g.shared.map((e) => /* @__PURE__ */ X.createElement(r, {
		key: e.id,
		label: e.name,
		detail: e.unsaved > 0 ? d("{state}, unsaved changes", { state: Ss(e) }) : Ss(e),
		title: e.problem || (e.mine ? d("A branch you share") : d("Shared by {name}", { name: e.ownerName })),
		actions: e.mine ? e.unsaved > 0 ? [{
			label: d("Update {name}", { name: e.name }),
			icon: d("Update"),
			title: x(d("{count} photos have changes teammates don't have yet: save them to the branch and share them", { count: e.unsaved })),
			disabled: b,
			onClick: () => void Q.updateBranch(e.id, e.name)
		}] : [] : [{
			label: d("Try {name}", { name: e.name }),
			icon: d("Try"),
			title: x(d("Open it on a branch of your own; sync with the room pauses until you go back")),
			disabled: b,
			onClick: () => void Q.tryBranch(e.id)
		}, ...e.merged ? [] : [{
			label: d("Merge {name}", { name: e.name }),
			icon: d("Merge"),
			title: x(g.branch ? d("Merge it into {branch}", { branch: g.branch }) : d("Merge it into the branch you're on")),
			disabled: b,
			onClick: () => void Z.confirmDialog({
				title: d("Merge branch"),
				message: Cs(e, g.branch, g.paused),
				confirmLabel: d("Merge")
			}).then((t) => t ? Q.mergeBranch(e.id) : void 0)
		}]],
		onRemove: e.mine ? () => void Q.unshareBranch(e.id) : void 0,
		removeLabel: d("Stop sharing {name}", { name: e.name })
	}))), S.length > 0 && /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(s, {
		value: C,
		onChange: p,
		options: S.map((e) => ({
			value: e,
			label: e
		})),
		ariaLabel: d("Branch to share")
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: v || !C,
		title: d("Let the room fetch, try and merge this branch; changes not yet saved on it are saved first"),
		onClick: () => void Q.shareBranch(C)
	}, d("Share"))), /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(u, {
		value: m,
		onChange: h,
		placeholder: d("New branch"),
		"aria-label": d("New branch name")
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: b || !m.trim(),
		title: x(d("Start a branch from here, to work on a look apart from the room")),
		onClick: () => void Q.newBranch(m).then((e) => e && h(""))
	}, d("Start")))) : /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: b,
		title: x(d("Keep a history of this project's edits, which branches are made from and shared")),
		onClick: () => void Q.startHistory()
	}, d("Start project history")), g.working && /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "secondary"
	}, g.working, "…"), (e.branchNote || g.problem) && /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "secondary",
		selectable: !0
	}, e.branchNote || g.problem)));
}
//#endregion
//#region src/ui/Notes.tsx
function Ts({ notes: e, toScreen: t }) {
	let { HandleDot: n } = $.develop, { tokens: r } = Z, i = Q.getView(), a = i.noteDraft;
	return /* @__PURE__ */ X.createElement("svg", {
		width: "100%",
		height: "100%",
		style: {
			position: "absolute",
			inset: 0,
			overflow: "visible",
			pointerEvents: "none"
		}
	}, e.map((e, a) => {
		let o = e.id === i.selectedNote;
		if (e.done && !o) return null;
		let s = t(e.x, e.y);
		return /* @__PURE__ */ X.createElement("g", {
			key: e.id,
			"data-note-pin": e.id
		}, /* @__PURE__ */ X.createElement(n, {
			at: s,
			selected: o
		}), /* @__PURE__ */ X.createElement("text", {
			x: s.x + 9,
			y: s.y - 7,
			fill: r.white,
			stroke: r.surface0,
			strokeWidth: 3,
			paintOrder: "stroke",
			style: { font: `${r.textXs} ${r.fontMono}` }
		}, a + 1));
	}), a && a.x >= 0 && /* @__PURE__ */ X.createElement(n, {
		at: t(a.x, a.y),
		hot: !0
	}));
}
function Es() {
	let e = X.useSyncExternalStore(Q.subscribe, Q.getView), t = e.phase === "running" ? e.here.developPhotoId : null;
	return {
		photoId: t,
		notes: t ? Q.notesFor(t) : [],
		view: e
	};
}
function Ds() {
	let e = $.develop.useDevelopOverlay(), t = $.develop.useCanvasToolHeld(), { photoId: n, notes: r, view: i } = Es();
	return t || !n || !i.prefs.notesOnPhoto || !e.toScreen ? null : /* @__PURE__ */ X.createElement("div", { style: {
		position: "absolute",
		inset: 0,
		overflow: "hidden",
		pointerEvents: "none"
	} }, /* @__PURE__ */ X.createElement(Ts, {
		notes: r,
		toScreen: e.toScreen
	}));
}
function Os() {
	let e = $.develop.useDevelopOverlay(), { photoId: t, notes: n } = Es(), r = o(), i = X.useRef(null), { toScreen: a, toImage: s } = e;
	return !t || !a || !s ? null : /* @__PURE__ */ X.createElement("div", {
		ref: i,
		style: {
			position: "absolute",
			inset: 0,
			overflow: "hidden"
		}
	}, /* @__PURE__ */ X.createElement("div", {
		"data-note-surface": "",
		title: r("Click where the note belongs"),
		style: {
			position: "absolute",
			inset: 0,
			cursor: $.cursors.resolve("crosshair"),
			touchAction: "none"
		},
		onPointerDown: (e) => {
			if (e.button !== 0 || !i.current) return;
			let t = $.develop.framePoint(i.current, e.clientX, e.clientY), n = s(t.x, t.y);
			n.x < 0 || n.x > 1 || n.y < 0 || n.y > 1 || (e.preventDefault(), e.stopPropagation(), Q.placeNote(n.x, n.y), $.develop.setCanvasTool(null));
		}
	}), /* @__PURE__ */ X.createElement(Ts, {
		notes: n,
		toScreen: a
	}));
}
var ks = {
	overlay: Os,
	zoomable: !0,
	onEscape: () => Q.cancelNote()
};
function As({ note: e, n: t, photoId: n }) {
	let { Button: r, Row: i, Stack: a, Text: s, TextInput: c, tokens: l } = Z, u = o(), [d, f] = X.useState(""), p = () => {
		Q.replyToNote(n, e.id, d), f("");
	};
	return /* @__PURE__ */ X.createElement("div", { style: {
		padding: "2px 0 2px 8px",
		borderLeft: `2px solid ${l.accent}`
	} }, /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement(s, { selectable: !0 }, e.text), e.replies.map((e) => /* @__PURE__ */ X.createElement(s, {
		key: e.id,
		size: "xs",
		tone: "secondary",
		selectable: !0
	}, Q.nameOf(e.by), ": ", e.text)), /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(c, {
		value: d,
		onChange: f,
		onKeyDown: (e) => {
			e.key === "Enter" && p();
		},
		placeholder: u("Reply"),
		"aria-label": u("Reply to note {n}", { n: t })
	})), /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		disabled: !d.trim(),
		onClick: p
	}, u("Reply")))));
}
function js({ view: e, now: t }) {
	let { Button: n, List: r, ListRow: i, Row: a, Section: s, Stack: c, Text: l, TextInput: u } = Z, d = $.develop.useCanvasToolHeld(), f = o(), [p, m] = X.useState(""), h = e.here.photoId;
	if (!h) return null;
	let g = Q.notesFor(h), _ = g.findIndex((t) => t.id === e.selectedNote), v = e.noteDraft?.photoId === h ? e.noteDraft : null, y = e.here.developPhotoId === h, b = !y && e.here.selectedIds.length > 1, x = !!v && v.x < 0, S = () => {
		Q.startNote(h), $.develop.setCanvasTool(ks);
	}, C = () => {
		Q.cancelNote(), d && $.develop.setCanvasTool(null), m("");
	}, w = () => {
		Q.postNote(p), m("");
	};
	return /* @__PURE__ */ X.createElement(s, {
		title: f("Notes"),
		right: x ? /* @__PURE__ */ X.createElement(n, {
			size: "sm",
			variant: "ghost",
			title: f("Click the photo where the note belongs"),
			onClick: C
		}, f("Cancel")) : /* @__PURE__ */ X.createElement(n, {
			size: "sm",
			variant: "ghost",
			disabled: !y || !!v,
			title: f(y ? "Pin a note to a point of the photo" : b ? "Notes are for one photo at a time: open one in Develop to pin a note to it" : "Open the photo in Develop to pin a note to it"),
			onClick: S
		}, f("Add note"))
	}, /* @__PURE__ */ X.createElement(c, { gap: 6 }, v && !x && /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(u, {
		value: p,
		autoFocus: !0,
		onChange: m,
		onKeyDown: (e) => {
			e.key === "Enter" && w(), e.key === "Escape" && C();
		},
		placeholder: f("Note"),
		"aria-label": f("Note")
	})), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		disabled: !p.trim(),
		onClick: w
	}, f("Post")), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		variant: "ghost",
		onClick: C
	}, f("Cancel"))), b && /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "muted"
	}, f("Select one photo to see its notes.")), !b && g.length === 0 && !v && /* @__PURE__ */ X.createElement(l, {
		size: "xs",
		tone: "muted"
	}, f("No notes on this photo.")), !b && g.length > 0 && /* @__PURE__ */ X.createElement(r, {
		ariaLabel: f("Notes"),
		onBackgroundClick: () => _ >= 0 && Q.selectNote(g[_].id)
	}, g.map((e, n) => /* @__PURE__ */ X.createElement(i, {
		key: e.id,
		label: `${n + 1}. ${e.text}`,
		detail: ds(e, (e) => Q.nameOf(e), t).detail,
		title: ds(e, (e) => Q.nameOf(e), t).title,
		selected: n === _,
		dimmed: e.done,
		onClick: () => Q.selectNote(e.id),
		actions: [{
			label: e.done ? f("Reopen note {n}", { n: n + 1 }) : f("Resolve note {n}", { n: n + 1 }),
			icon: e.done ? "↺" : "✓",
			title: e.done ? f("Reopen") : f("Resolve"),
			pressed: e.done,
			onClick: () => Q.resolveNote(h, e.id, !e.done)
		}],
		onRemove: () => void Z.confirmDialog({
			title: f("Delete note"),
			message: f("Delete this note and its replies for everyone in the room?"),
			confirmLabel: f("Delete"),
			variant: "danger"
		}).then((t) => t && Q.deleteNote(h, e.id)),
		removeLabel: f("Delete note {n}", { n: n + 1 })
	}))), !b && _ >= 0 && /* @__PURE__ */ X.createElement(As, {
		key: g[_].id,
		note: g[_],
		n: _ + 1,
		photoId: h
	})));
}
//#endregion
//#region src/ui/CollabPanel.tsx
function Ms() {
	return X.useSyncExternalStore(Q.subscribe, Q.getView);
}
function Ns(e = 5e3) {
	let [t, n] = X.useState(Date.now());
	return X.useEffect(() => {
		let t = setInterval(() => n(Date.now()), e);
		return () => clearInterval(t);
	}, [e]), t;
}
function Ps({ view: e }) {
	let { Field: t, Row: n, Select: r, TextInput: i } = Z, a = o(), [s, c] = X.useState(e.profile.name);
	return X.useEffect(() => c(e.profile.name), [e.profile.name]), /* @__PURE__ */ X.createElement(n, {
		gap: 8,
		align: "flex-end"
	}, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(t, { label: a("Your name") }, /* @__PURE__ */ X.createElement(i, {
		value: s,
		onChange: c,
		onBlur: () => Q.setProfile({
			...e.profile,
			name: s.trim()
		}),
		placeholder: a("Shown to the team"),
		"aria-label": a("Your name")
	}))), /* @__PURE__ */ X.createElement("div", { style: { width: 110 } }, /* @__PURE__ */ X.createElement(t, { label: a("Role") }, /* @__PURE__ */ X.createElement(r, {
		value: e.profile.role,
		onChange: (t) => Q.setProfile({
			...e.profile,
			role: ee.find((e) => e === t) ?? ""
		}),
		options: [{
			value: "",
			label: a("None")
		}, ...ee.map((e) => ({
			value: e,
			label: a(ts[e])
		}))],
		ariaLabel: a("Your role")
	}))));
}
var Fs = {
	display: "flex",
	flexDirection: "column",
	overflowWrap: "anywhere",
	minWidth: 0
};
function Is({ view: e, now: t }) {
	let { Badge: n, Button: r, Card: i, Section: a, Stack: s, Text: c } = Z, l = o(), u = e.room, d = e.engine;
	if (!u) return null;
	let f = u.transport === "folder" ? l("Shared folder: {folder}", { folder: u.folderLabel || l("chosen folder") }) : e.relayMode === "socket" ? l("Relay, live connection.") : l("Relay, checked every few seconds."), p = e.phase === "running" ? d?.phase === "live" ? l("Connected") : d?.phase === "offline" ? l("Offline") : d?.phase === "problem" ? l("Problem") : l("Connecting") : e.phase === "starting" ? l("Starting") : e.phase === "problem" ? l("Problem") : l("Paused"), m = e.phase === "problem" ? e.problem : d?.phase === "live" ? "" : d?.detail ?? "";
	return /* @__PURE__ */ X.createElement(i, null, /* @__PURE__ */ X.createElement(a, {
		title: l("Room"),
		right: /* @__PURE__ */ X.createElement(n, null, p)
	}, /* @__PURE__ */ X.createElement(s, { gap: 6 }, /* @__PURE__ */ X.createElement("div", { style: Fs }, /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary",
		title: u.transport === "folder" ? l("It keeps the record; through it, changes take seconds to minutes.") : void 0
	}, f)), m && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "danger"
	}, m), d && d.members.length > 0 && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, l("Connected directly to {direct} of {count} teammates", {
		direct: d.members.filter((e) => e.link === "direct").length,
		count: d.members.length
	})), e.phase === "other-project" && /* @__PURE__ */ X.createElement(s, { gap: 6 }, /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, l("This room follows {project}. Open it to sync, or let the room follow the project open now.", { project: u.project || l("another project") })), /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		onClick: () => void Q.useOpenProject()
	}, l("Use this project"))), e.phase === "no-project" && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, l("Open the shoot's folder to sync.")), d && d.unsent > 0 && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, l("{count} changes waiting to be sent", { count: d.unsent })), d && d.rejected > 0 && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "warning"
	}, l("{count} entries turned away: not sealed with this room's code", { count: d.rejected })), d?.held.map((e) => /* @__PURE__ */ X.createElement(c, {
		key: e.by,
		size: "xs",
		tone: "warning"
	}, l("{name}'s clock runs {time} ahead; their changes wait until it is set right.", {
		name: e.name,
		time: ss(e.aheadMs)
	}))), u.transport === "relay" && e.phase === "running" && e.relayMode === "poll" && e.socketAccess !== "unavailable" && /* @__PURE__ */ X.createElement(zs, {
		relayUrl: u.relayUrl,
		access: e.socketAccess
	}), /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "muted"
	}, l("Last change from the team: {time}", { time: os(Rs(e), t) })), e.roomId && /* @__PURE__ */ X.createElement("div", { style: Fs }, /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "muted",
		mono: !0,
		selectable: !0
	}, l("Room id"), " ", Ls(e.roomId)[0], /* @__PURE__ */ X.createElement("wbr", null), Ls(e.roomId)[1])))));
}
function Ls(e) {
	let t = Math.ceil(e.length / 2);
	return [e.slice(0, t), e.slice(t)];
}
function Rs(e) {
	let t = (e.engine?.members ?? []).map((e) => e.lastChangeAt).filter((e) => e !== null);
	return t.length ? Math.max(...t) : null;
}
function zs({ relayUrl: e, access: t }) {
	let { Button: n, Text: r } = Z, i = o();
	return t === "after-restart" ? /* @__PURE__ */ X.createElement(r, {
		size: "xs",
		tone: "secondary"
	}, i("Restart Safelight to switch to the live connection.")) : /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		onClick: () => void Q.allowLiveConnection(e)
	}, i("Use a live connection"));
}
function Bs({ text: e }) {
	let { Text: t } = Z;
	return /* @__PURE__ */ X.createElement(t, {
		size: "xs",
		tone: "secondary",
		truncate: !0,
		title: e
	}, e);
}
function Vs({ view: e, now: t }) {
	let { ColourMark: n, Section: r, Stack: i, Row: a, Text: s, tokens: c } = Z, l = o(), u = e.engine?.members ?? [];
	return /* @__PURE__ */ X.createElement(r, { title: l("People") }, u.length === 0 ? /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "muted"
	}, l("Nobody else has been heard from yet.")) : /* @__PURE__ */ X.createElement(i, { gap: 4 }, u.map((e) => /* @__PURE__ */ X.createElement(a, {
		key: e.id,
		gap: 6,
		align: "baseline"
	}, /* @__PURE__ */ X.createElement(n, {
		colour: e.fresh ? c.labelGreen : c.textMuted,
		filled: e.fresh
	}), /* @__PURE__ */ X.createElement(s, null, e.name), e.role && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "muted"
	}, l(ts[e.role])), /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(Bs, { text: e.fresh ? e.photo ? fs(e.module, e.editing, e.role, Q.photoNameFor(e.photo)) : fs(e.module, !1, e.role, null) : l("seen {time}", { time: os(e.seenAt, t) }) })), /* @__PURE__ */ X.createElement("span", { style: { flex: "none" } }, /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: e.link === "direct" ? "success" : "muted",
		title: ls(e)
	}, cs(e)))))));
}
function Hs({ view: e, ids: t }) {
	let { Button: n, Row: r, Select: i } = Z, a = o(), [s, c] = X.useState(""), [l, u] = X.useState("editing"), d = e.team.some((e) => e.id === s) ? s : "";
	return /* @__PURE__ */ X.createElement(r, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(i, {
		value: d,
		onChange: c,
		options: [{
			value: "",
			label: a("Nobody")
		}, ...e.team.map((e) => ({
			value: e.id,
			label: e.name
		}))],
		ariaLabel: a("Send to")
	})), /* @__PURE__ */ X.createElement("div", { style: { width: 92 } }, /* @__PURE__ */ X.createElement(i, {
		value: l,
		onChange: (e) => Nt(e) && u(e),
		options: jt.map((e) => ({
			value: e,
			label: a(as[e])
		})),
		ariaLabel: a("For")
	})), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		disabled: t.length === 0,
		title: a(d ? "Assign the selected photos and set their stage to match" : "Take the selected photos off everyone's list"),
		onClick: () => Q.assign(t, d, d ? l : null)
	}, a("Send")));
}
function Us({ view: e }) {
	let { Button: t, Section: n, SegmentedControl: r, Stack: i, Text: a } = Z, c = o(), l = e.here.selectedIds.length ? e.here.selectedIds : e.here.photoId ? [e.here.photoId] : [], u = e.here.photoId, d = u ? Q.photoInfo(u) : null;
	return !u || !d ? null : /* @__PURE__ */ X.createElement(n, { title: l.length > 1 ? c("{count} photos", { count: l.length }) : c("This photo") }, /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		value: d.stage,
		onChange: (e) => {
			let t = Ye(e) ? e : void 0;
			t && Q.setStage(l, t);
		},
		options: Ue.map((e) => ({
			value: e,
			label: c(ns[e])
		}))
	}), d.assignee && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, d.assigneeName === "you" ? c("Assigned to you") : c("Assigned to {name}", { name: d.assigneeName })), /* @__PURE__ */ X.createElement(Hs, {
		view: e,
		ids: l
	}), d.editedBy.length > 0 && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "warning"
	}, c("Being edited by {names}", { names: s(d.editedBy) })), d.viewedBy.length > 0 && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, c("Also open for {names}", { names: s(d.viewedBy) })), d.waitingEdit && /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, c("{name} changed this photo's edit.", { name: d.waitingEditBy })), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		title: c("Otherwise it is applied when you leave the photo"),
		onClick: () => void Q.applyWaitingEdit(u)
	}, c("Apply their edit"))), d.tooBig && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, c("Part of this edit is too big to share (over 200 KB) and stays here."))));
}
function Ws({ view: e }) {
	let { Button: t, Row: n, Section: r, Stack: i, Text: a, TextInput: s } = Z, c = o(), [l, u] = X.useState(""), [d, f] = X.useState(null), p = e.here.selectedIds.length ? e.here.selectedIds : e.here.photoId ? [e.here.photoId] : [], m = e.here.photoId ? Q.photoInfo(e.here.photoId) : null, h = () => {
		Q.createCollection(l) && u("");
	};
	return /* @__PURE__ */ X.createElement(r, { title: c("Team collections") }, /* @__PURE__ */ X.createElement(i, { gap: 4 }, e.collections.map((r) => {
		let i = e.filter.collection === r.id, o = m?.collections.includes(r.id) ?? !1;
		return d?.id === r.id ? /* @__PURE__ */ X.createElement(s, {
			key: r.id,
			value: d.name,
			autoFocus: !0,
			onChange: (e) => f({
				id: r.id,
				name: e
			}),
			onBlur: () => {
				Q.renameCollection(r.id, d.name), f(null);
			},
			onKeyDown: (e) => {
				e.key === "Enter" && e.currentTarget.blur(), e.key === "Escape" && f(null);
			},
			"aria-label": c("Collection name")
		}) : /* @__PURE__ */ X.createElement(n, {
			key: r.id,
			gap: 4
		}, /* @__PURE__ */ X.createElement("div", {
			onDoubleClick: () => f({
				id: r.id,
				name: r.name
			}),
			title: c("Double-click to rename"),
			style: {
				flex: 1,
				minWidth: 0
			}
		}, /* @__PURE__ */ X.createElement(a, { truncate: !0 }, r.name, " ", /* @__PURE__ */ X.createElement(a, { tone: "muted" }, r.count))), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			active: i,
			title: c("Show only this collection in the grid"),
			onClick: () => Q.setFilter({
				...e.filter,
				collection: i ? "" : r.id
			})
		}, c("Show")), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			disabled: p.length === 0,
			title: c(o ? "Take the selected photos out" : "Add the selected photos"),
			onClick: () => Q.setInCollection(p, r.id, !o)
		}, c(o ? "Remove" : "Add")), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			title: c("Delete this collection for everyone"),
			onClick: () => void Z.confirmDialog({
				title: c("Delete team collection"),
				message: c("Delete “{name}” for everyone in the room? The photos stay where they are.", { name: r.name }),
				confirmLabel: c("Delete"),
				variant: "danger"
			}).then((e) => e && Q.deleteCollection(r.id))
		}, "✕"));
	}), /* @__PURE__ */ X.createElement(n, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ X.createElement(s, {
		value: l,
		onChange: u,
		onKeyDown: (e) => {
			e.key === "Enter" && h();
		},
		placeholder: c("New collection"),
		"aria-label": c("New collection name")
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: !l.trim(),
		onClick: h
	}, c("New")))));
}
function Gs({ view: e }) {
	let { Section: t, Select: n, Stack: r, Toggle: i } = Z, a = o();
	return /* @__PURE__ */ X.createElement(t, { title: a("Grid") }, /* @__PURE__ */ X.createElement(r, { gap: 6 }, /* @__PURE__ */ X.createElement(n, {
		value: e.filter.stage,
		onChange: (t) => Q.setFilter({
			...e.filter,
			stage: Ye(t) ? t : ""
		}),
		options: [{
			value: "",
			label: a("Every stage")
		}, ...Ue.map((e) => ({
			value: e,
			label: a(rs[e])
		}))],
		ariaLabel: a("Show photos at stage")
	}), /* @__PURE__ */ X.createElement(i, {
		checked: e.filter.assignedToMe,
		onChange: (t) => Q.setFilter({
			...e.filter,
			assignedToMe: t
		}),
		label: a("Assigned to me")
	}), /* @__PURE__ */ X.createElement(i, {
		checked: e.filter.hideOthersEditing,
		onChange: (t) => Q.setFilter({
			...e.filter,
			hideOthersEditing: t
		}),
		label: a("Hide photos others are editing")
	})));
}
function Ks({ view: e }) {
	let { Button: t, Field: n, Section: r, Stack: i, Text: a, TextInput: s, Toggle: c } = Z, l = o(), u = e.realtime.turn, [d, f] = X.useState(u?.url ?? ""), [p, m] = X.useState(u?.username ?? ""), [h, g] = X.useState(u?.credential ?? ""), _ = e.engine?.compaction ? /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "warning",
		selectable: !0
	}, l("The room's record isn't being kept small: {problem}", { problem: e.engine.compaction })) : null;
	if (!e.directAvailable) return /* @__PURE__ */ X.createElement(r, { title: l("Connections") }, /* @__PURE__ */ X.createElement(i, { gap: 8 }, /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, l("Direct connections aren't available in this window.")), _));
	let v = Be(d), y = d !== (u?.url ?? "") || p !== (u?.username ?? "") || h !== (u?.credential ?? "");
	return /* @__PURE__ */ X.createElement(r, { title: l("Connections") }, /* @__PURE__ */ X.createElement(i, { gap: 8 }, _, /* @__PURE__ */ X.createElement(c, {
		checked: e.realtime.publicSignalling,
		onChange: (t) => Q.setRealtime({
			...e.realtime,
			publicSignalling: t
		}),
		label: /* @__PURE__ */ X.createElement("span", { title: e.room?.transport === "relay" ? l("Teammates connect directly, so changes arrive at once. To find each other they leave sealed notes on public Nostr relays and WebTorrent trackers, which see your IP address and a room tag that changes daily, never your photos or edits. Off, they find each other through your relay.") : l("Teammates connect directly, so changes arrive at once. To find each other they leave sealed notes on public Nostr relays and WebTorrent trackers, which see your IP address and a room tag that changes daily, never your photos or edits. Off, they find each other through the shared folder, which is slower.") }, l("Find teammates over the internet")),
		ariaLabel: l("Find teammates over the internet")
	}), /* @__PURE__ */ X.createElement(n, { label: l("TURN server (optional)") }, /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement(s, {
		value: d,
		onChange: f,
		placeholder: "turns:turn.your-studio.com:5349",
		"aria-label": l("TURN server"),
		title: l("For networks that block direct connections, if your studio runs one: turn: or turns: address.")
	}), /* @__PURE__ */ X.createElement(s, {
		value: p,
		onChange: m,
		placeholder: l("User name"),
		"aria-label": l("TURN user name")
	}), /* @__PURE__ */ X.createElement(s, {
		value: h,
		onChange: g,
		type: "password",
		placeholder: l("Password"),
		"aria-label": l("TURN password")
	}), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: !y || d !== "" && !v,
		onClick: () => Q.setRealtime({
			...e.realtime,
			turn: v ? {
				url: v,
				username: p,
				credential: h
			} : null
		})
	}, l("Save"))))));
}
function qs({ autoStage: e }) {
	let { Button: t, Row: n, Stack: r, Toggle: i } = Z, a = o(), [s, c] = X.useState(!1);
	return /* @__PURE__ */ X.createElement(r, { gap: 8 }, /* @__PURE__ */ X.createElement(i, {
		checked: e,
		onChange: (e) => Q.setAutoStage(e),
		label: a("Advance stages automatically")
	}), /* @__PURE__ */ X.createElement(n, { gap: 6 }, /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		onClick: () => void Q.copyCode().then(() => {
			c(!0), setTimeout(() => c(!1), 2e3);
		})
	}, a(s ? "Copied" : "Copy room code")), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "danger",
		onClick: () => void Z.confirmDialog({
			title: a("Leave room"),
			message: a("Stop syncing with this room on this computer? Your catalogue keeps everything it has. You can join again with the room code."),
			confirmLabel: a("Leave")
		}).then((e) => e ? Q.leaveRoom() : void 0)
	}, a("Leave room"))));
}
function Js() {
	let { Stack: e, Text: t } = Z, n = o(), r = Ms(), i = Ns();
	return r.mainWindow ? /* @__PURE__ */ X.createElement("div", { style: { padding: 12 } }, /* @__PURE__ */ X.createElement(e, { gap: 14 }, /* @__PURE__ */ X.createElement(Ps, { view: r }), r.room ? /* @__PURE__ */ X.createElement(X.Fragment, null, /* @__PURE__ */ X.createElement(Is, {
		view: r,
		now: i
	}), r.phase === "running" && /* @__PURE__ */ X.createElement(X.Fragment, null, /* @__PURE__ */ X.createElement(Vs, {
		view: r,
		now: i
	}), /* @__PURE__ */ X.createElement(Us, { view: r }), /* @__PURE__ */ X.createElement(js, {
		view: r,
		now: i
	}), /* @__PURE__ */ X.createElement(xs, { now: i }), /* @__PURE__ */ X.createElement(Ws, { view: r }), /* @__PURE__ */ X.createElement(ws, { view: r }), /* @__PURE__ */ X.createElement(Gs, { view: r }), /* @__PURE__ */ X.createElement(Ks, { view: r })), /* @__PURE__ */ X.createElement(qs, { autoStage: Q.autoStage() })) : /* @__PURE__ */ X.createElement(vs, null))) : /* @__PURE__ */ X.createElement("div", { style: { padding: 12 } }, /* @__PURE__ */ X.createElement(t, {
		size: "xs",
		tone: "secondary"
	}, n("Studio Collab runs in the main window. What you change here reaches the room through it.")));
}
//#endregion
//#region src/ui/PresenceBar.tsx
function Ys() {
	let { ColourMark: e, Text: t, tokens: n } = Z;
	o();
	let r = Ms(), i = (r.engine?.members ?? []).filter((e) => e.fresh);
	return r.phase !== "running" || i.length === 0 ? null : /* @__PURE__ */ X.createElement("div", { style: {
		display: "flex",
		gap: 14,
		padding: "3px 10px",
		borderBottom: `1px solid ${n.borderSubtle}`,
		overflow: "hidden",
		whiteSpace: "nowrap"
	} }, i.map((r) => /* @__PURE__ */ X.createElement("span", {
		key: r.id,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 5
		}
	}, /* @__PURE__ */ X.createElement(e, {
		colour: r.editing ? n.labelYellow : n.labelGreen,
		filled: r.editing
	}), /* @__PURE__ */ X.createElement(t, null, r.name), r.photo && /* @__PURE__ */ X.createElement(t, { tone: "secondary" }, fs(r.module, r.editing, r.role, Q.photoNameFor(r.photo))))));
}
//#endregion
//#region src/index.tsx
var Xs = `${k}.panel`, Zs = null;
function Qs(e) {
	i(e.i18n);
	let t = /* @__PURE__ */ new Set(), n = new Ro($o(e, t));
	Zs = n, es(e.react, e.ui, n, e), e.registerPanel({
		id: Xs,
		title: "Studio Collab",
		component: Js,
		defaultDock: {
			module: "library",
			direction: "right"
		}
	}), e.registerSlot({
		id: `${k}.presence`,
		slot: "library-subbar",
		component: Ys
	}), e.registerSlot({
		id: `${k}.notes`,
		slot: "develop-canvas-overlay",
		component: Ds
	}), e.registerThumbnailBadge({
		id: `${k}.stage`,
		component: gs,
		order: 60
	}), e.registerThumbnailBadge({
		id: `${k}.assignee`,
		component: _s,
		order: 50
	}), e.registerSettings({
		title: "Studio Collab",
		fields: Ee
	}), e.registerCatalogHooks({
		id: `${k}.edits`,
		onEditCommit: async ({ photo: e }) => {
			for (let n of t) n(e.id);
		}
	}), e.registerExportProcessor({
		id: `${k}.exported`,
		label: "Studio Collab",
		settings: [{
			key: "markExported",
			label: "Mark exported photos as Exported for the team",
			type: "boolean",
			default: !0
		}],
		process: async (e, t, r) => (r.markExported !== !1 && n.markExported(t.id), e)
	}), n.start();
}
function $s() {
	Zs?.dispose(), Zs = null;
}
//#endregion
export { Xs as PANEL_ID, Qs as activate, $s as deactivate };

//# sourceMappingURL=index.js.map