//#region src/crypto/base64.ts
var e = /^[A-Za-z0-9_-]*$/;
function t(e) {
	let t = "";
	for (let n of e) t += String.fromCharCode(n);
	return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function n(t) {
	if (!e.test(t) || t.length % 4 == 1) return null;
	let n = t.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - t.length % 4) % 4);
	try {
		let e = atob(n), t = new Uint8Array(e.length);
		for (let n = 0; n < e.length; n++) t[n] = e.charCodeAt(n);
		return t;
	} catch {
		return null;
	}
}
//#endregion
//#region src/crypto/room.ts
var r = /^slc1-[A-Za-z0-9_-]{43}$/, i = new TextEncoder().encode("safelight-studio-collab/1"), a = "s1.", o = 12;
function s() {
	return "slc1-" + t(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
}
function c(e) {
	let t = e.trim();
	return r.test(t) ? t : null;
}
async function l(e, t, n) {
	let r = await crypto.subtle.deriveBits({
		name: "HKDF",
		hash: "SHA-256",
		salt: i,
		info: new TextEncoder().encode(t)
	}, e, n * 8);
	return new Uint8Array(r);
}
var u = (e) => [...e].map((e) => e.toString(16).padStart(2, "0")).join("");
async function d(e) {
	let r = n(e.slice(5));
	if (!r) throw Error("Not a room code");
	let i = await crypto.subtle.importKey("raw", r, "HKDF", !1, ["deriveBits"]), [a, o, s] = await Promise.all([
		l(i, "room-id", 16),
		l(i, "seal-key", 32),
		l(i, "relay-token", 32)
	]), c = await crypto.subtle.importKey("raw", o, "AES-GCM", !1, ["encrypt", "decrypt"]);
	return {
		roomId: u(a),
		relayToken: t(s),
		sealKey: c
	};
}
var f = (e) => new TextEncoder().encode(`studio-collab/1/${e}`);
async function p(e, n) {
	let r = crypto.getRandomValues(new Uint8Array(o)), i = new TextEncoder().encode(JSON.stringify(n)), s = await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv: r,
		additionalData: f(e.roomId)
	}, e.sealKey, i);
	return `${a}${t(r)}.${t(new Uint8Array(s))}`;
}
async function m(e, t) {
	if (!t.startsWith(a)) return null;
	let [r, i, s] = t.slice(3).split(".");
	if (s !== void 0 || !r || !i) return null;
	let c = n(r), l = n(i);
	if (!c || c.length !== o || !l) return null;
	try {
		let t = await crypto.subtle.decrypt({
			name: "AES-GCM",
			iv: c,
			additionalData: f(e.roomId)
		}, e.sealKey, l);
		return JSON.parse(new TextDecoder().decode(t));
	} catch {
		return null;
	}
}
//#endregion
//#region src/sync/clock.ts
var h = 6e5;
function g(e, t) {
	return e ? t ? e[0] === t[0] ? e[1] > t[1] : e[0] > t[0] : !0 : !1;
}
function _(e) {
	return Array.isArray(e) && e.length === 2 && typeof e[0] == "number" && Number.isFinite(e[0]) && typeof e[1] == "string";
}
var v = class {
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
		return e[0] > this.now() + h;
	}
	get lastAt() {
		return this.last;
	}
}, y = [
	"shooter",
	"culler",
	"editor",
	"exporter"
], b = /^[pc]:./, x = 512, S = (e) => typeof e == "object" && !!e && !Array.isArray(e), C = (e, t = x) => typeof e == "string" && e.length <= t, w = (e) => typeof e == "number" && Number.isInteger(e) && e >= 1, T = (e) => y.some((t) => t === e);
function E(e, t = 0) {
	return t > 32 ? !1 : e === null || typeof e == "string" || typeof e == "boolean" ? !0 : typeof e == "number" ? Number.isFinite(e) : Array.isArray(e) ? e.every((e) => E(e, t + 1)) : S(e) && Object.values(e).every((e) => E(e, t + 1));
}
function D(e) {
	return Array.isArray(e) && e.length === 3 && C(e[0], 2048) && b.test(e[0]) && C(e[1]) && e[1] !== "" && E(e[2]);
}
function ee(e) {
	return Array.isArray(e) && e.length === 4 && D(e.slice(0, 3)) && _(e[3]);
}
function te(e) {
	let t = {};
	if (S(e)) for (let [n, r] of Object.entries(e)) C(r) && (t[n] = r);
	return t;
}
function ne(e) {
	let t = {};
	if (S(e)) for (let [n, r] of Object.entries(e)) n && C(n, 64) && w(r) && (t[n] = r);
	return t;
}
function re(e, t) {
	return !Array.isArray(e.regs) || !e.regs.every(ee) ? null : {
		v: 1,
		kind: "state",
		by: t,
		regs: e.regs,
		fp: te(e.fp),
		seen: ne(e.seen)
	};
}
function ie(e, t) {
	return !C(e.to, 64) || e.to === "" || !("body" in e) || !E(e.body) ? null : {
		v: 1,
		kind: "parcel",
		by: t,
		to: e.to,
		body: e.body
	};
}
function ae(e, t) {
	return !w(e.seq) || !_(e.at) || e.at[1] !== t || !Array.isArray(e.ch) || !e.ch.every(D) ? null : {
		v: 1,
		kind: "ops",
		by: t,
		name: C(e.name, 80) ? e.name : "",
		seq: e.seq,
		at: e.at,
		ch: e.ch,
		fp: te(e.fp),
		...e.quiet === !0 ? { quiet: !0 } : {}
	};
}
function oe(e, t) {
	return typeof e.wall != "number" || !Number.isFinite(e.wall) ? null : {
		v: 1,
		kind: "presence",
		by: t,
		name: C(e.name, 80) ? e.name : "",
		role: T(e.role) ? e.role : "",
		module: C(e.module, 64) ? e.module : "",
		photo: C(e.photo, 2048) ? e.photo : "",
		editing: e.editing === !0,
		wall: e.wall,
		app: C(e.app, 32) ? e.app : "",
		seen: ne(e.seen),
		...e.left === !0 ? { left: !0 } : {},
		...typeof e.every == "number" && Number.isInteger(e.every) && e.every >= 1e3 && e.every <= 6e5 ? { every: e.every } : {}
	};
}
function se(e) {
	return !S(e) || e.v !== 1 || !C(e.by, 64) || e.by === "" ? null : e.kind === "ops" ? ae(e, e.by) : e.kind === "presence" ? oe(e, e.by) : e.kind === "state" ? re(e, e.by) : e.kind === "parcel" ? ie(e, e.by) : null;
}
//#endregion
//#region src/settings.ts
var O = "studio-collab", ce = "profile", le = "room", ue = "members", de = "autoStage", fe = "realtime", pe = "trunks", me = "historyName", he = "badgeStage", ge = "badgeAssignee", _e = "notesOnPhoto", ve = [
	{
		key: me,
		label: "Use my Studio Collab name for project history",
		type: "boolean",
		default: !0
	},
	{
		key: he,
		label: "Show each photo's stage on its thumbnail",
		type: "boolean",
		default: !0
	},
	{
		key: ge,
		label: "Show who a photo is sent to on its thumbnail",
		type: "boolean",
		default: !0
	},
	{
		key: _e,
		label: "Show review notes on the photo in Develop",
		type: "boolean",
		default: !0
	}
], ye = "room-code", k = (e) => typeof e == "object" && !!e && !Array.isArray(e), A = (e) => typeof e == "string" ? e : "", be = (e) => y.some((t) => t === e);
function xe(e) {
	let t = e.get(ce, null);
	return k(t) ? {
		name: A(t.name).slice(0, 80),
		role: be(t.role) ? t.role : ""
	} : {
		name: "",
		role: ""
	};
}
function Se(e, t) {
	e.set(ce, {
		name: t.name.slice(0, 80),
		role: t.role
	});
}
function Ce(e) {
	let t;
	try {
		t = new URL(e.trim());
	} catch {
		return null;
	}
	return t.protocol !== "https:" || t.username || t.password || t.search || t.hash ? null : `${t.origin}${t.pathname.replace(/\/+$/, "")}`;
}
var we = (e) => new URL(e).origin.replace(/^https:/, "wss:");
function Te(e) {
	let t = e.get(le, null);
	if (!k(t)) return null;
	let n = t.keychain === !0, r = n ? "" : c(A(t.code));
	if (r === null) return null;
	let i = {
		code: r,
		keychain: n,
		project: A(t.project)
	};
	if (t.transport === "folder" && A(t.folderToken)) return {
		...i,
		transport: "folder",
		folderToken: A(t.folderToken),
		folderLabel: A(t.folderLabel)
	};
	let a = Ce(A(t.relayUrl));
	return t.transport === "relay" && a ? {
		...i,
		transport: "relay",
		relayUrl: a
	} : null;
}
function Ee(e, t) {
	e.set(le, t);
}
function De(e, t) {
	let n = e.get(ue, {}), r = {};
	if (k(n)) for (let [e, t] of Object.entries(n)) typeof t == "string" && /^[0-9a-f]{16}$/.test(t) && (r[e] = t);
	let i = r[t];
	if (i) return i;
	let a = [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(8))].map((e) => e.toString(16).padStart(2, "0")).join("");
	return e.set(ue, {
		...r,
		[t]: a
	}), a;
}
var Oe = (e) => e.get(de, !0) !== !1, ke = (e, t) => e.get(t, !0) !== !1;
function Ae(e, t) {
	let n = e.get(pe, null), r = k(n) ? n[t] : void 0;
	return typeof r == "string" ? r : "";
}
function je(e, t, n) {
	let r = e.get(pe, null), i = {};
	if (k(r)) for (let [e, t] of Object.entries(r)) typeof t == "string" && (i[e] = t);
	e.set(pe, {
		...i,
		[t]: n
	});
}
function Me(e) {
	let t = e.trim();
	return /^turns?:[^\s'"]+$/i.test(t) ? t : null;
}
function Ne(e) {
	let t = e.get(fe, null);
	if (!k(t)) return {
		publicSignalling: !0,
		turn: null
	};
	let n = k(t.turn) ? t.turn : null, r = n ? Me(A(n.url)) : null;
	return {
		publicSignalling: t.publicSignalling !== !1,
		turn: n && r ? {
			url: r,
			username: A(n.username),
			credential: A(n.credential)
		} : null
	};
}
function Pe(e, t) {
	e.set(fe, t);
}
//#endregion
//#region src/sync/catalog-sync.ts
var Fe = [
	"shot",
	"culled",
	"edited",
	"exported"
], Ie = [
	"none",
	"pick",
	"reject"
], Le = [
	"none",
	"red",
	"yellow",
	"green",
	"blue",
	"purple"
], Re = (e) => typeof e == "string" && Ie.some((t) => t === e), ze = (e) => typeof e == "string" && Le.some((t) => t === e), Be = (e) => typeof e == "number" && Number.isInteger(e) && e >= 0 && e <= 5, Ve = (e) => typeof e == "string" && Fe.some((t) => t === e), He = (e) => Ve(e) ? Fe.indexOf(e) : 0, Ue = 20, We = 100, Ge = "Original", Ke = (e) => e === "rating" || e === "flag" || e === "label" || e.startsWith("kw/");
function j(e) {
	let t = e.relPath.replace(/\\/g, "/").normalize("NFC");
	return e.copyOf ? `p:${t}#copy:${e.copyName ?? "copy"}` : `p:${t}`;
}
function qe(e) {
	return [
		e.filename,
		e.fileSize,
		e.exif.dateTimeOriginal ?? "",
		e.exif.subSecTimeOriginal ?? ""
	].join("|");
}
var Je = (e) => JSON.stringify(e ?? null), Ye = (e) => typeof e == "object" && !!e && !Array.isArray(e);
function M(e, t) {
	let n = (e, t) => Ye(t) ? Object.fromEntries(Object.entries(t).sort(([e], [t]) => e < t ? -1 : +(e > t))) : t;
	return JSON.stringify(e ?? null, n) === JSON.stringify(t ?? null, n);
}
function Xe(e) {
	return e === null || typeof e == "string" || typeof e == "boolean" ? !0 : typeof e == "number" ? Number.isFinite(e) : Array.isArray(e) ? e.every(Xe) : typeof e == "object" && e !== void 0 && Object.values(e).every(Xe);
}
var Ze = class {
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
		for (let { photo: t, changes: n } of e) this.recordPhoto(t, n.filter(([, e, n]) => !this.holds(t.id, e) || !M(this.value(t.id, e), n)));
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
		for (let e = 0; e < t.length; e += Ue) {
			if (e > 0 && await new Promise((e) => setTimeout(e, We)), this.paused || !this.running) return;
			await Promise.all(t.slice(e, e + Ue).map((e) => this.applyEdit(e.id)));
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
				let e = j(t);
				if (this.byKey.set(e, t.id), this.keyOf.set(t.id, e), t.copyOf) continue;
				let n = qe(t);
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
			(!a || g(t, a.stamp)) && n.set(e, {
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
			let o = j(e);
			n.push(...t(o, a)), r[o] = qe(e);
		}
		this.opts.engine.record(n, r);
	}
	value(e, t) {
		let n;
		for (let r of this.entitiesFor(e)) {
			if (!this.state.has(r, t)) continue;
			let e = this.state.stamp(r, t);
			(!n || g(e, n.stamp)) && (n = {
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
			i && i[1] !== t && g(i, n) && (n = i);
		}
		return n?.[1];
	}
	stageOf(e) {
		let t = this.value(e, "stage");
		return Ve(t) ? t : "shot";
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
		let n = j(e), r = [], i = (i, a, o) => {
			let s = this.holds(e.id, i);
			(s || !o) && (s && (t || M(this.value(e.id, i), a)) || r.push([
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
		let r = j(e), i = t.some(([, e]) => e === "rating" || e === "flag" || e === "label");
		!n && i && this.opts.autoStage() && He(this.value(e.id, "stage")) < He("culled") && t.push([
			r,
			"stage",
			"culled"
		]), this.opts.engine.record(t, { [r]: qe(e) }, { quiet: n });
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
		let o = j(n), s = this.photoFields(e, "e/");
		if (t && Object.keys(s).length) return;
		let c = this.baseFor(e, s, i);
		if (this.editBase.set(e, a), !c && this.opts.catalog.editedAt && this.opts.catalog.editedAt(e) === void 0) return;
		let l = [], u = !1, d = !!c && c === r, f = (e, t, n, r) => {
			Xe(t) && (Je(t).length > 204800 ? u = !0 : c && M(n, t) || !d && r !== void 0 && M(r, t) || l.push([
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
			t != null && !M(t, this.bagDefault(e)) && l.push([
				o,
				`e/b/${e}`,
				null
			]);
		}
		u ? this.oversized.add(e) : this.oversized.delete(e), l.length !== 0 && (!t && this.opts.autoStage() && He(this.value(e, "stage")) < He("edited") && l.push([
			o,
			"stage",
			"edited"
		]), this.opts.engine.record(l, { [o]: qe(n) }, { quiet: t }));
	}
	baseFor(e, t, n) {
		if (Object.keys(t).some((e) => e.startsWith("e/p/"))) return this.editBase.get(e) ?? n.stack[n.currentIndex - 1];
	}
	markExported(e) {
		let t = this.opts.catalog.photos().find((t) => t.id === e);
		if (!t || !this.opts.autoStage()) return;
		let n = j(t);
		this.value(e, "stage") !== "exported" && this.opts.engine.record([[
			n,
			"stage",
			"exported"
		]], { [n]: qe(t) });
	}
	setStage(e, t) {
		for (let n of e) {
			let e = this.opts.catalog.photos().find((e) => e.id === n);
			if (!e) continue;
			let r = j(e);
			this.opts.engine.record([[
				r,
				"stage",
				t
			]], { [r]: qe(e) });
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
			e && (o.field.startsWith("e/") ? t || r.add(e) : Ke(o.field) ? (n.add(e), i.add(o.by)) : a = !0);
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
		Be(n) && n !== e.rating && await t.setRating(e.id, n);
		let r = this.value(e.id, "flag");
		Re(r) && r !== e.flag && await t.setFlag(e.id, r);
		let i = this.value(e.id, "label");
		ze(i) && i !== e.colorLabel && await t.setColorLabel(e.id, i);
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
				if (M(i.get(e), n)) continue;
				s[e] = n;
			} else if (t.startsWith("e/b/")) {
				if (this.isComputed(e) || (n === null ? !(e in a) : M(o(e), n))) continue;
				let t = n !== null || !M(a[e], this.bagDefault(e));
				if (n === null ? delete a[e] : a[e] = n, !t) continue;
			} else continue;
			r && c.push(r);
		}
		let l = this.opts.engine.memberId, u = [...new Set(c.sort((e, t) => g(e, t) ? -1 : +!!g(t, e)).map((e) => e[1]))].filter((e) => e !== l);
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
			label: Ge,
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
}, Qe = 400, $e = 3, et = 24, tt = 120;
function nt([e, t, n]) {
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
		n.slice(0, tt)
	] : [
		e,
		t,
		typeof n == "object" && n ? null : n
	];
}
var rt = (e) => Array.isArray(e) && e.length === 3 && typeof e[0] == "string" && typeof e[1] == "string";
function it(e) {
	return typeof e == "object" && !!e && "by" in e && "seq" in e && "at" in e && "ch" in e && "phrases" in e && "photos" in e && "keys" in e && typeof e.by == "string" && typeof e.seq == "number" && typeof e.at == "number" && typeof e.phrases == "number" && typeof e.photos == "number" && Array.isArray(e.keys) && e.keys.length <= et && e.keys.every((e) => typeof e == "string") && Array.isArray(e.ch) && e.ch.length <= 4 && e.ch.every(rt);
}
var at = /* @__PURE__ */ new Set([
	"rating",
	"flag",
	"label",
	"stage",
	"assignee"
]);
function ot([e, t, n]) {
	return e.startsWith("c:branch.") ? t === "deleted" ? `${e}|deleted` : e : e.startsWith("c:") ? `c|${t}|${JSON.stringify(n)}` : at.has(t) ? t : t.startsWith("e/") ? "e" : /^n\/[0-9a-f]{8}$/.test(t) ? n === null ? "n-" : "n+" : t.includes("/r/") ? "nr" : `${t}|${JSON.stringify(n)}`;
}
function st(e) {
	let t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set();
	for (let i of e.ch) {
		i[0].startsWith("p:") && n.add(i[0]);
		let e = ot(i);
		r.add(e);
		let a = t.get(e), o = nt(i);
		a && at.has(o[1]) && JSON.stringify(a[2]) !== JSON.stringify(o[2]) ? t.set(e, [
			a[0],
			a[1],
			null
		]) : !a && t.size <= $e && t.set(e, o);
	}
	return {
		by: e.by,
		seq: e.seq,
		at: e.at[0],
		ch: [...t.values()],
		phrases: r.size,
		photos: n.size,
		keys: n.size <= et ? [...n] : []
	};
}
var ct = 3e4;
function lt(e) {
	if (e.ch.length !== e.phrases || e.photos === 0) return null;
	let t = /* @__PURE__ */ new Map();
	for (let n of e.ch) {
		if (!n[0].startsWith("p:")) return null;
		t.set(ot(n), n);
	}
	return t;
}
function ut(e) {
	let t = e.keys.length === e.photos ? lt(e) : null;
	return t ? [...t.keys()].filter((e) => e !== "stage").sort().join("|") : "";
}
function dt(e) {
	let t = e.map((e) => lt(e) ?? /* @__PURE__ */ new Map()), n = [];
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
		keys: r.length <= et ? r : []
	};
}
function ft(e) {
	let t = [], n = [], r = /* @__PURE__ */ new Set(), i = () => {
		n.length && t.push(n.length === 1 ? n[0] : dt(n)), n = [], r = /* @__PURE__ */ new Set();
	};
	for (let t of e) {
		let e = n[n.length - 1], a = ut(t);
		e && a !== "" && a === ut(n[0]) && t.by === e.by && e.at - t.at <= ct && !t.keys.some((e) => r.has(e)) || i(), n.push(t);
		for (let e of t.keys) r.add(e);
	}
	return i(), t;
}
var pt = (e, t) => t.at - e.at || t.seq - e.seq || (e.by < t.by ? 1 : -1), mt = class e {
	entries = [];
	ids = /* @__PURE__ */ new Set();
	max;
	constructor(e = Qe) {
		this.max = e;
	}
	add(e) {
		if (e.quiet) return;
		let t = `${e.by}/${e.seq}`;
		this.ids.has(t) || (this.ids.add(t), this.take(st(e)));
	}
	take(e) {
		this.entries.push(e), this.entries.sort(pt);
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
		for (let e of t.filter(it)) {
			let t = `${e.by}/${e.seq}`;
			n.ids.has(t) || (n.ids.add(t), n.take(e));
		}
		return n;
	}
}, ht = (e) => e.replace(/^p:/, "").replace(/#copy:.*$/, "").split("/").pop() ?? "", gt = {
	shot: "Shot",
	culled: "Culled",
	edited: "Edited",
	exported: "Exported"
};
function _t(e, t) {
	let n = t ? "them" : "it";
	return e === "rating" ? `rated ${n}` : e === "flag" ? `flagged ${n}` : e === "label" ? `labelled ${n}` : e === "stage" ? t ? "changed their stages" : "changed its stage" : t ? "changed who they're sent to" : "changed who it's sent to";
}
function vt(e, t, n) {
	let [r, i, a] = e, o = (e) => a === e, s = n ? "them" : "it";
	if (r.startsWith("c:branch.")) {
		let e = t.branchName(r) ?? "a branch";
		return i === "name" ? `shared the branch “${e}”` : i === "head" ? `updated the branch “${e}”` : i === "deleted" && o(!0) ? `stopped sharing the branch “${e}”` : null;
	}
	if (r.startsWith("c:")) return i === "name" ? `named a team collection “${String(a)}”` : i === "deleted" && o(!0) ? "deleted a team collection" : null;
	if (at.has(i) && a === null) return _t(i, n);
	if (i === "rating") return a === 0 ? n ? "cleared their ratings" : "cleared its rating" : `rated ${s} ★${String(a)}`;
	if (i === "flag") return o("pick") ? `picked ${s}` : o("reject") ? `rejected ${s}` : `unflagged ${s}`;
	if (i === "label") return o("none") ? n ? "cleared their labels" : "cleared its label" : `labelled ${s} ${String(a)}`;
	if (i.startsWith("kw/")) return `${o(!0) ? "added" : "removed"} “${i.slice(3)}”`;
	if (i === "stage") return `moved ${s} to ${gt[String(a)] ?? String(a)}`;
	if (i === "assignee") return a === "" ? `took ${s} off everyone's list` : `sent ${s} to ${a === t.me ? "you" : t.nameOf(String(a))}`;
	if (i.startsWith("e/")) return n ? "changed their edits" : "changed its edit";
	if (i.startsWith("col/")) {
		let e = t.collectionName(i.slice(4)) ?? "a team collection";
		return o(!0) ? `added ${s} to ${e}` : `took ${s} out of ${e}`;
	}
	return /^n\/[0-9a-f]{8}$/.test(i) ? a === null ? "deleted a note" : "left a note" : i.includes("/r/") ? "replied to a note" : i.endsWith("/done") ? o(!0) ? "resolved a note" : "reopened a note" : null;
}
function yt(e) {
	return e.length > 1 ? `${e.slice(0, -1).join(", ")} and ${e[e.length - 1]}` : e[0] ?? "";
}
function bt(e, t) {
	return t === 0 ? `Caught up with what ${yt(e)} changed while you were away.` : `Caught up: ${yt(e)} changed ${t} ${t === 1 ? "photo" : "photos"} while you were away.`;
}
function xt(e, t) {
	let n = [];
	for (let r of e.ch) {
		let i = vt(r, t, e.photos > 1);
		i && !n.includes(i) && n.push(i);
	}
	let r = Math.max(e.phrases, n.length) - $e, i = r > 0 ? `${n.slice(0, $e).join(", ")} and ${r} more` : n.join(", ");
	return {
		who: e.by === t.me ? "You" : t.nameOf(e.by),
		what: i,
		where: e.photos === 1 && e.keys[0] ? ht(e.keys[0]) : e.photos > 1 ? `${e.photos} photos` : "",
		photos: e.keys
	};
}
//#endregion
//#region src/sync/assign.ts
var St = [
	"culling",
	"editing",
	"export"
], Ct = {
	culling: "shot",
	editing: "culled",
	export: "edited"
}, wt = (e) => St.some((t) => t === e), Tt = /^[0-9a-f]{16}$/;
function Et(e, t, n, r = "shot") {
	let i = [[
		e,
		"assignee",
		t
	]];
	return n && He(r) < He(Ct[n]) && i.push([
		e,
		"stage",
		Ct[n]
	]), i;
}
var Dt = (e) => typeof e == "string" && Tt.test(e) ? e : "", Ot = 2e3, kt = "[0-9a-f]{8}", At = /^[0-9a-f]{16}$/, jt = RegExp(`^n/(${kt})$`), Mt = RegExp(`^n/(${kt})/r/(${kt})$`), Nt = RegExp(`^n/(${kt})/done$`), Pt = () => [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join(""), Ft = (e) => Math.min(Math.max(e, 0), 1);
function It(e) {
	let t = e.trim().slice(0, Ot);
	if (!t) throw Error("A note needs some words");
	return t;
}
var Lt = (e) => typeof e == "object" && !!e && !Array.isArray(e), Rt = (e) => typeof e == "number" && Number.isFinite(e);
function zt(e, t) {
	if (!Lt(e) || typeof e.text != "string" || typeof e.by != "string" || !Rt(e.at) || !At.test(e.by) || t !== void 0 && t !== e.by) return null;
	let n = e.text.trim().slice(0, Ot);
	return n ? {
		text: n,
		by: e.by,
		at: e.at
	} : null;
}
function Bt(e, t = () => void 0) {
	let n = /* @__PURE__ */ new Map();
	for (let [r, i] of Object.entries(e)) {
		let e = jt.exec(r)?.[1], a = e ? zt(i, t(r)) : null;
		e && a && Lt(i) && Rt(i.x) && Rt(i.y) && n.set(e, {
			id: e,
			x: Ft(i.x),
			y: Ft(i.y),
			...a,
			done: !1,
			replies: []
		});
	}
	for (let [r, i] of Object.entries(e)) {
		let e = Mt.exec(r), a = e ? n.get(e[1]) : void 0, o = a ? zt(i, t(r)) : null;
		e && a && o && a.replies.push({
			id: e[2],
			...o
		});
		let s = Nt.exec(r), c = s ? n.get(s[1]) : void 0;
		c && (c.done = i === !0);
		let l = c?.done ? t(r) : void 0;
		c && l && (c.resolvedBy = l);
	}
	let r = (e, t) => e.at - t.at || (e.id < t.id ? -1 : 1);
	for (let e of n.values()) e.replies.sort(r);
	return [...n.values()].sort(r);
}
function Vt(e, t, n, r) {
	let i = Pt(), a = {
		x: Ft(t.x),
		y: Ft(t.y),
		text: It(t.text),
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
function Ht(e, t, n, r, i) {
	return [
		e,
		`n/${t}/r/${Pt()}`,
		{
			text: It(n),
			by: r,
			at: i
		}
	];
}
var Ut = (e, t, n) => [
	e,
	`n/${t}/done`,
	n
], Wt = (e, t) => [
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
], Gt = {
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
}, Kt = (e) => Object.prototype.hasOwnProperty.call(Gt, e);
function qt(e) {
	return !(e instanceof Error) || !("code" in e) || typeof e.code != "string" ? null : Kt(e.code) ? e.code : null;
}
function Jt(e) {
	let t = qt(e);
	return (t ? Gt[t] : void 0) ?? (e instanceof Error ? e.message : String(e));
}
function Yt(e) {
	let t = qt(e);
	return t === "not-found" ? "That branch isn't in their history any more." : t === "too-large" ? "That branch is too big to send this way." : t === "not-initialized" || t === "no-project" ? "Their project has no history open now." : "They couldn't send that branch.";
}
function Xt(e) {
	return e === !1 ? "" : Gt[e] ?? "";
}
//#endregion
//#region src/git/packs.ts
var Zt = 24576, Qt = /^[0-9a-f]{40}$/;
function* $t(e, n) {
	let r = Math.max(1, Math.ceil(n.bytes.length / Zt));
	for (let i = 0; i < r; i++) {
		let a = t(n.bytes.subarray(i * Zt, (i + 1) * Zt));
		yield {
			t: "pack",
			x: e,
			i,
			n: r,
			head: n.head,
			ref: n.ref,
			d: a
		};
	}
}
function en(e) {
	if (typeof e != "object" || !e || Array.isArray(e) || e.t !== "pack") return null;
	let { x: t, i: n, n: r, head: i, ref: a, d: o } = e;
	return typeof t != "string" || !t || t.length > 64 || typeof i != "string" || !Qt.test(i) || typeof a != "string" || a.length > 256 || typeof o != "string" || typeof r != "number" || !Number.isInteger(r) || r < 1 || r > 2731 || typeof n != "number" || !Number.isInteger(n) || n < 0 || n >= r ? null : {
		t: "pack",
		x: t,
		i: n,
		n: r,
		head: i,
		ref: a,
		d: o
	};
}
var tn = class {
	partial = /* @__PURE__ */ new Map();
	finished = /* @__PURE__ */ new Set();
	take(e, t) {
		let r = en(e), i = r ? n(r.d) : null;
		if (!r || !i) return null;
		let a = `${t}/${r.x}`;
		if (this.finished.has(a)) return null;
		if (i.length > 24576) return this.partial.delete(a), this.finished.add(a), null;
		let o = this.partial.get(a) ?? {
			n: r.n,
			head: r.head,
			ref: r.ref,
			parts: /* @__PURE__ */ new Map(),
			bytes: 0
		};
		if (o.n !== r.n || o.head !== r.head || o.parts.has(r.i)) return null;
		if (o.bytes + i.length > 67108864) return this.partial.delete(a), this.finished.add(a), null;
		if (o.parts.set(r.i, i), o.bytes += i.length, this.partial.set(a, o), o.parts.size < o.n) return null;
		this.partial.delete(a), this.finished.add(a);
		let s = [...o.parts.values()].reduce((e, t) => e + t.length, 0), c = new Uint8Array(s), l = 0;
		for (let e = 0; e < o.n; e++) {
			let t = o.parts.get(e) ?? /* @__PURE__ */ new Uint8Array();
			c.set(t, l), l += t.length;
		}
		return {
			transfer: r.x,
			pack: {
				bytes: c,
				head: o.head,
				ref: o.ref
			}
		};
	}
	drop(e, t) {
		this.partial.delete(`${e}/${t}`), this.finished.add(`${e}/${t}`);
	}
	held() {
		return this.partial.size;
	}
}, nn = "c:branch.", rn = /^c:branch\.([0-9a-f]{8})$/, an = /^[0-9a-f]{40}$/, on = /^[0-9a-f]{16}$/, sn = 64, cn = 2, ln = "try/", un = "c:room", dn = "main", fn = 6e5, pn = 3e5, mn = 500, hn = 1e3, gn = 3e3, _n = (e) => [...crypto.getRandomValues(new Uint8Array(e))].map((e) => e.toString(16).padStart(2, "0")).join(""), vn = (e) => typeof e == "object" && !!e && !Array.isArray(e);
function yn(e, t) {
	return e.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || t;
}
var bn = class {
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
	assembler = new tn();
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
		let t = this.opts.engine.state.value(un, "trunk");
		return typeof t == "string" && t && t.length <= 200 ? (this.opts.trunk.set(t), t) : dn;
	}
	async makersTrunk(e) {
		return (await this.opts.git.branches.list().catch(() => [])).some((e) => e.name === dn) || !e || e.startsWith(ln) ? null : (this.opts.trunk.set(e), e);
	}
	async start() {
		this.founded && this.opts.engine.state.value(un, "trunk") !== this.founded && this.opts.engine.record([[
			un,
			"trunk",
			this.founded
		]]), this.offs.push(this.opts.git.onChange(() => void this.queueRefresh()), this.opts.engine.subscribe(() => {
			this.followed && this.trunk() !== this.followed && this.queueRefresh();
		})), this.headPoll = setInterval(() => void this.checkHead(), this.opts.headPollMs ?? gn), await this.queueRefresh();
	}
	stop() {
		this.stopped = !0;
		for (let e of this.offs.splice(0)) e();
		for (let e of [this.writingBack, this.retry]) e && clearTimeout(e);
		this.headPoll && clearInterval(this.headPoll);
		for (let e of this.asks.values()) e.reject(/* @__PURE__ */ Error("Left the room"));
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
			this.problem = Jt(e), this.notify();
		}), this.work;
	}
	get me() {
		return this.opts.engine.memberId;
	}
	willWriteBack(e) {
		let t = this.trunk();
		this.writingBack && clearTimeout(this.writingBack), this.writingBack = setTimeout(() => {
			this.writingBack = null, this.queueRefresh();
		}, pn), e.kind === "switch" && (this.switchedTo = e.ref ?? null), (e.kind === "switch" || this.branch !== t) && this.pauseFirst("here");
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
				limit: hn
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
		}, mn));
	}
	advertiseHeads() {
		let e = this.opts.engine.state, t = [];
		for (let n of e.entityKeys(nn)) {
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
		for (let n of e.entityKeys(nn)) {
			let r = rn.exec(n)?.[1], i = e.value(n, "name"), a = e.value(n, "owner"), o = e.value(n, "head");
			r && typeof a == "string" && on.test(a) && this.writtenBy(n, [
				"name",
				"owner",
				"head"
			], a) && (e.value(n, "deleted") === !0 && this.writtenBy(n, ["deleted"], a) || typeof i == "string" && i && typeof o == "string" && an.test(o) && t.push({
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
		await this.run("Starting the project history", () => this.opts.git.init());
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
		if (!n) throw Error(`There is no branch “${e}” in this project's history.`);
		let r = this.roomBranches().find((t) => t.owner === this.me && t.name === e);
		if (r) return {
			id: r.id,
			saved: t
		};
		let i = _n(4), a = `${nn}${i}`;
		return this.opts.engine.record([
			[
				a,
				"name",
				e
			],
			[
				a,
				"owner",
				this.me
			],
			[
				a,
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
		if (!t) throw Error("That branch isn't shared any more.");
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
				problem: Jt(t)
			}), this.notify(), t;
		}
	}
	async request(e, t, n = "") {
		let r = _n(8), i = [.../* @__PURE__ */ new Set([...this.have, ...this.local.map((e) => e.head)])].slice(-64), a = this.opts.askTimeoutMs ?? fn, o = new Promise((i, o) => {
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
		if (!vn(e)) return;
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
			this.asks.delete(n), r.reject(Error(typeof e.why == "string" ? e.why.slice(0, 200) : "They couldn't send that branch."));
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
		if (this.serving.size >= cn) {
			this.opts.engine.sendParcel(t, [{
				t: "nope",
				x: n,
				why: "They're sending other branches: try again in a moment."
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
			if (!r || !a) return await i("That branch isn't shared.");
			let o = [];
			for (let e of Array.isArray(t) ? t.slice(0, sn) : []) typeof e == "string" && an.test(e) && await this.hasCommit(e) && o.push(e);
			let s = await this.opts.git.objects.pack({
				ref: e,
				have: o
			});
			if (s.bytes.length > 67108864) return await i("That branch is too big to send this way.");
			let c = this.halted, l = `${n}/${r}`;
			function* u() {
				for (let e of $t(r, s)) {
					if (c.has(l)) return;
					yield e;
				}
			}
			await this.opts.engine.sendParcel(n, u(), r), c.delete(l);
		} catch (e) {
			await i(Yt(e)).catch(() => {});
		}
	}
	async run(e, t) {
		this.working = e, this.problem = "", this.notify();
		try {
			return await t();
		} catch (e) {
			throw this.problem = Jt(e), e;
		} finally {
			this.working = "", await this.queueRefresh();
		}
	}
	pauseFirst(e) {
		this.paused || (this.paused = !0, this.pausedBy = e, this.opts.pause());
	}
	async tryBranch(e) {
		let t = await this.fetch(e), n = this.roomBranches().find((t) => t.id === e);
		n && await this.run(`Opening ${n.name}`, async () => {
			this.pauseFirst("here");
			let e = this.opts.git;
			if (n.owner === this.me) {
				await e.branches.switch(n.name);
				return;
			}
			let r = `${ln}${yn(this.opts.engine.nameOf(n.owner), n.owner.slice(0, 8))}/${n.name.split("/").map((e) => yn(e, "branch")).join("/")}`;
			this.local.some((e) => e.name === r) || await e.branches.create(r, this.trunk()), await e.branches.switch(r), await e.checkout({ ref: t });
		});
	}
	async newBranch(e) {
		await this.run(`Starting ${e}`, async () => {
			let t = this.opts.git, n = await t.branches.nameProblem(e);
			if (n) throw Object.assign(Error(n.message), { code: n.code });
			this.pauseFirst("here"), this.unsaved(await t.status()) && await t.commit(`Before switching to ${e}`), await t.branches.create(e, "HEAD"), await t.branches.switch(e);
		});
	}
	async save(e) {
		await this.run("Saving", () => this.opts.git.commit(e || void 0));
	}
	async backToRoom() {
		let e = this.trunk();
		await this.run("Going back to the room", () => this.opts.git.branches.switch(e));
	}
	async merge(e) {
		let t = await this.fetch(e), n = this.roomBranches().find((t) => t.id === e), r = n ? `Merge ${n.name} from ${this.opts.engine.nameOf(n.owner)}` : void 0;
		return this.run(`Merging ${n?.name ?? "the branch"}`, () => this.opts.git.merge(t, { message: r }));
	}
}, xn = /^c:([0-9a-f]{8})$/;
function Sn(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e.entityKeys("p:")) for (let [r, i] of Object.entries(e.fields(n, "col/"))) i === !0 && t.set(r.slice(4), (t.get(r.slice(4)) ?? 0) + 1);
	let n = [];
	for (let r of e.entityKeys("c:")) {
		let i = xn.exec(r)?.[1], a = e.value(r, "name");
		i && !En(e, i) && typeof a == "string" && n.push({
			id: i,
			name: a,
			count: t.get(i) ?? 0
		});
	}
	return n.sort((e, t) => e.name.localeCompare(t.name));
}
function Cn(e, t) {
	let n = [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join("");
	return e.record([[
		`c:${n}`,
		"name",
		t.trim().slice(0, 120)
	]]), n;
}
function wn(e, t, n) {
	e.record([[
		`c:${t}`,
		"name",
		n.trim().slice(0, 120)
	]]);
}
function Tn(e, t) {
	e.record([[
		`c:${t}`,
		"deleted",
		!0
	]]);
}
var En = (e, t) => e.value(`c:${t}`, "deleted") === !0;
function Dn(e, t, n, r, i) {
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
var On = (e, t, n) => e.value(t, `col/${n}`) === !0, kn = class {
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
}, An = class e {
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
		return g(r, i.get(t)?.s) ? (i.set(t, {
			v: n,
			s: r
		}), this.entities.set(e, i), !0) : !1;
	}
	noteFingerprints(e) {
		for (let [t, n] of Object.entries(e)) this.fingerprints.set(t, n);
	}
	apply(e) {
		if (this.hasSeen(e.by, e.seq)) return [];
		let t = this.seen.get(e.by) ?? new kn();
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
			let e = this.seen.get(t) ?? new kn();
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
		for (let t of this.entities.values()) for (let n of t.values()) g(n.s, e) && (e = n.s);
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
			for (let [e, n] of Object.entries(r)) Array.isArray(n) && n.length === 2 && _(n[1]) && t.set(e, {
				v: n[0],
				s: n[1]
			});
			n.entities.set(e, t);
		}
		for (let [e, r] of Object.entries(t.seen ?? {})) {
			let t = new kn();
			t.upTo = Number.isInteger(r.upTo) ? r.upTo : 0;
			for (let e of Array.isArray(r.extra) ? r.extra : []) Number.isInteger(e) && t.extra.add(e);
			n.seen.set(e, t);
		}
		for (let [e, r] of Object.entries(t.fp ?? {})) typeof r == "string" && n.fingerprints.set(e, r);
		return n;
	}
}, jn = 400, Mn = 12e4, Nn = 200, Pn = 2e3, Fn = 5e3, In = 5e3, Ln = 15e3, Rn = 3e4, zn = 1e4, Bn = 2e3, Vn = [
	1,
	1,
	0
];
function Hn(e, t) {
	let n = e.split(".").map(Number);
	if (n.length < 3 || n.some((e) => !Number.isInteger(e))) return !1;
	for (let e = 0; e < t.length; e++) if (n[e] !== t[e]) return n[e] > t[e];
	return !0;
}
function Un(e) {
	let t = [];
	for (let n of e) {
		let e = t.at(-1);
		e && e[0].quiet === n.quiet ? e.push(n) : t.push([n]);
	}
	return t;
}
function Wn(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = JSON.stringify([n[0], n[1]]);
		t.delete(e), t.set(e, n);
	}
	return [...t.values()];
}
var Gn = class {
	state = new An();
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
	activityLog = new mt();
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
		this.opts = e, this.now = e.now ?? Date.now, this.clock = new v(e.memberId, this.now);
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
			this.state = An.fromJSON(e.state), this.cursor = e.cursor, this.outbox = [...e.outbox], this.seq = e.seq, this.activityLog = mt.fromJSON(e.activity), this.compactedSeq = e.compactedSeq ?? 0, this.compactedCursor = e.compactedCursor ?? 0;
			for (let [t, n] of Object.entries(e.names ?? {})) typeof n == "string" && this.names.set(t, n.slice(0, 80));
			for (let e of this.activityLog.list()) e.by !== this.opts.memberId && e.at > (this.lastChange.get(e.by) ?? 0) && this.lastChange.set(e.by, e.at);
		}
		this.clock = new v(this.opts.memberId, this.now, Math.max(e?.clock ?? 0, this.state.latest()?.[0] ?? 0)), this.opts.onLoaded?.();
		let t = this.opts.transport({
			get: () => this.cursor,
			set: (e) => this.setCursor(e)
		});
		this.transport = t, await t.start(this.sink()), await this.idle(), this.seq = Math.max(this.seq, this.state.highest(this.opts.memberId));
		let { authors: n, photos: r } = this.catchingUp;
		!this.firstJoin && n.size && (this.caught = {
			authors: [...n].sort(),
			photos: r.size
		}), this.ready = !0, this.tickTimer = setInterval(() => this.tick(), In), this.presenceTimerEvery = setInterval(() => void this.sendPresence(), this.presenceEvery()), this.flush(), this.publishOutbox(), this.sendPresence(), this.notify();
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
		return this.realtime ? Ln : Rn;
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
		if (!r?.sendParcel) throw Error("This room's connection can't carry that to one teammate.");
		let { room: i, memberId: a } = this.opts;
		async function* o() {
			for (let n of t) yield await p(i, {
				v: 1,
				kind: "parcel",
				by: a,
				to: e,
				body: n
			});
		}
		await r.sendParcel(e, o(), n);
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
			n.length && (n.length >= jn || i + e > Mn) ? (r.push([t]), i = e) : (n.push(t), i += e);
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
			a.push(await p(this.opts.room, s));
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
			if (!t || !Hn(t.app, Vn) || (t.seen?.[e] ?? 0) < this.seq) return !1;
		}
		return !0;
	}
	compactionDue() {
		let e = this.opts.compactEvery ?? Bn, t = this.transport;
		if (e <= 0 || this.compactionRefused || !t?.compact || !this.ready || this.compacting) return !1;
		let n = t.compaction === "own", r = n ? this.seq - this.compactedSeq : this.cursor - this.compactedCursor;
		if (r < e) return !1;
		let i = n ? this.state.registers().filter((e) => e[3][1] === this.opts.memberId).length : this.state.registers().length;
		return r >= 2 * Math.ceil(i / jn);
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
				fresh: !!a && !a.presence.left && Math.abs(e - a.presence.wall) <= t && e - a.receivedAt <= 2 * (a.presence.every ?? Rn) + zn,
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
			let e = se(await m(this.opts.room, t.data));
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
			let e = se(await m(this.opts.room, r.data));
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
		let n = se(await m(this.opts.room, e));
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
			for (let n of Un(e)) t.push(...await this.sealRun(n));
			this.afterApplied(t, !0), this.publishOutbox();
		});
	}
	async sealRun(e) {
		let t = Wn(e.flatMap((e) => e.changes)), n = Object.assign({}, ...e.map((e) => e.fp)), r = e[0]?.quiet ?? !1, i = [];
		for (let e = 0; e < t.length; e += jn) {
			let a = t.slice(e, e + jn), o = new Set(a.map((e) => e[0])), s = {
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
			i.push(...this.state.apply(s)), this.activityLog.add(s), this.outbox.push(await p(this.opts.room, s));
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
					let t = this.outbox.slice(0, Nn);
					await e.publish(t), this.outbox.splice(0, t.length), this.scheduleSave();
				}
			} catch (e) {
				this.detail = e instanceof Error ? e.message : String(e), this.later(() => void this.publishOutbox(), Fn);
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
		this.farewell = await p(this.opts.room, this.presenceNow(!0));
	}
	async sendPresence(e = !1) {
		if (!(!this.transport || this.stopped && !e)) try {
			await this.transport.publishPresence(await p(this.opts.room, this.presenceNow(e))), e || await this.sealFarewell();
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
		}, Pn));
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
}, Kn = /^[0-9a-f]{16}$/, qn = /^ops-(\d{6})(.*)\.log$/, Jn = /^h1 (\d+)$/, Yn = /^snap-(\d{6})(.*)\.log$/, Xn = "h1 end", Zn = "parcels", Qn = /^([0-9a-f]{16})-(\d+)-([0-9a-f]{8,32})\.log$/, $n = 36e5, er = 6e4, tr = [".studio-collab", "studio-collab"], nr = 3e4, rr = "presence.log", ir = "signal.log", ar = (e) => `ops-${String(e).padStart(6, "0")}.log`, or = (e) => `snap-${String(e).padStart(6, "0")}.log`, sr = (e) => /^[.~]/.test(e) || /\.tmp$/i.test(e);
function cr(e) {
	let t = sr(e) ? null : qn.exec(e);
	return t ? Number(t[1]) : null;
}
function lr(e) {
	let t = sr(e) ? null : Yn.exec(e);
	return t ? Number(t[1]) : null;
}
function ur(e) {
	let t = e.lastIndexOf("\n");
	return t === -1 ? {
		lines: [],
		length: 0
	} : {
		lines: e.slice(0, t).split("\n").map((e) => e.replace(/\r$/, "")),
		length: t + 1
	};
}
var dr = class {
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
			await (await this.ownFolder()).writeText(rr, `${this.lastWords ?? e}\n`);
		});
		return this.writes = t.catch(() => {}), t;
	}
	farewell(e) {
		this.lastWords = e, this.own?.writeText(rr, `${e}\n`).catch(() => {});
	}
	publishSignal(e) {
		this.signals = [...this.signals, e].slice(-8);
		let t = `${this.signals.join("\n")}\n`, n = this.writes.then(async () => (await this.ownFolder()).writeText(ir, t));
		return this.writes = n.catch(() => {}), n;
	}
	sendParcel(e, t, n) {
		let r = this.writes.then(async () => {
			let r = await this.parcelsFolder(), i = n && /^[0-9a-f]{8,32}$/.test(n) ? n : [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(4))].map((e) => e.toString(16).padStart(2, "0")).join("");
			async function* a() {
				for await (let e of t) yield e;
				yield Xn;
			}
			await r.writeLines(`${e}-${this.opts.now()}-${i}.log`, a());
		});
		return this.writes = r.catch(() => {}), r;
	}
	forgetParcel(e, t) {
		let n = this.writes.then(async () => {
			let n = await this.parcelsFolder();
			for (let r of await n.list()) {
				let i = Qn.exec(r.name);
				r.kind === "file" && i?.[1] === e && i[3] === t && await n.remove(r.name);
			}
		});
		return this.writes = n.catch(() => {}), n;
	}
	async parcelsFolder() {
		let e = await (await this.ownFolder()).folder(Zn, !0);
		if (!e) throw Error("Couldn't make this computer's parcels folder in the room");
		return e;
	}
	async sweepParcels() {
		let e = this.opts.now();
		if (e - this.sweptAt < er || (this.sweptAt = e, !(await (await this.ownFolder()).list()).some((e) => e.name === Zn && e.kind === "directory"))) return;
		let t = await this.parcelsFolder();
		for (let n of await t.list()) {
			let r = Qn.exec(n.name)?.[2];
			n.kind === "file" && r && e - Number(r) > $n && await t.remove(n.name);
		}
	}
	compact(e) {
		let t = this.writes.then(async () => {
			let t = await this.ownFolder(), n = this.snapshot + 1;
			if (await t.writeText(or(n), `${e.map((e) => `${e}\n`).join("")}${Xn}\n`), this.snapshot = n, this.segmentEntries > 0) {
				let e = this.segmentLines;
				this.segment++, this.segmentText = `h1 ${e}\n`, this.segmentLines = 1, this.segmentEntries = 0, await t.writeText(ar(this.segment), this.segmentText);
			}
			for (let e of await t.list()) {
				if (e.kind !== "file") continue;
				let r = cr(e.name), i = lr(e.name);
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
		let [e, t] = tr, n = !1;
		for (let e of tr) {
			let r = await this.membersUnder(e, !1);
			if (r) {
				if (await r.folder(this.opts.memberId, !1)) return e;
				e === t && (n = !0);
			}
		}
		return n ? t : e;
	}
	async membersFolders() {
		let e = this.opts.now(), t = this.members?.length === tr.length;
		if (this.members && (t || e - this.membersLookedAt < nr)) return this.members;
		this.membersLookedAt = e, await this.ownFolder();
		let n = [];
		for (let e of tr) {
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
		if (!e) throw Error("Couldn't make the room's folder");
		let t = await e.folder(this.opts.memberId, !0);
		if (!t) throw Error("Couldn't make this computer's folder in the room");
		return this.own = t, t;
	}
	async openOwn() {
		let e = await this.ownFolder(), t = (await e.list()).filter((e) => e.kind === "file"), n = t.map((e) => qn.exec(e.name)?.[2] === "" ? cr(e.name) : null).filter((e) => e !== null), r = t.map((e) => Yn.exec(e.name)?.[2] === "" ? lr(e.name) : null).filter((e) => e !== null);
		this.snapshot = Math.max(0, ...r), this.segment = n.length ? Math.max(...n) : 1;
		let { lines: i } = ur(await e.readText(ar(this.segment)) ?? "");
		this.segmentText = i.length ? `${i.join("\n")}\n` : "", this.segmentLines = i.length, this.segmentEntries = i.filter((e) => !Jn.test(e)).length;
	}
	async append(e) {
		if (e.length === 0) return;
		let t = await this.ownFolder();
		for (let n of e) {
			if (this.segmentEntries >= this.opts.maxSegmentLines || this.segmentEntries > 0 && this.segmentText.length + n.length + 1 > this.opts.maxSegmentBytes) {
				await t.writeText(ar(this.segment), this.segmentText);
				let e = this.segmentLines;
				this.segment++, this.segmentText = `h1 ${e}\n`, this.segmentLines = 1, this.segmentEntries = 0;
			}
			this.segmentText += `${n}\n`, this.segmentLines++, this.segmentEntries++;
		}
		await t.writeText(ar(this.segment), this.segmentText);
	}
	async readAll() {
		let e = this.sink;
		if (e) try {
			await this.sweepParcels();
			for (let { top: t, folder: n } of await this.membersFolders()) for (let r of await n.list()) {
				if (r.kind !== "directory" || !Kn.test(r.name)) continue;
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
		let a = await t.list(), o = ur(await t.readText(rr) ?? "").lines.at(-1) ?? null;
		if (o && o !== i.presence && (i.presence = o, n.presence(o, e)), n.signal && e !== this.opts.memberId) {
			let r = ur(await t.readText(ir) ?? "").lines.filter(Boolean);
			for (let t of r) i.signals.has(t) || n.signal(t, e);
			i.signals = new Set(r);
		}
		n.parcel && e !== this.opts.memberId && a.some((e) => e.name === Zn && e.kind === "directory") && await this.readParcels(e, t, i, n);
		let s = a.filter((e) => e.kind === "file"), c = s.map((e) => ({
			name: e.name,
			generation: lr(e.name)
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
			let { lines: s, length: c } = ur(o), u = s.slice(a.lines).filter((e) => e && !e.startsWith("h1 ")).map((t) => ({
				data: t,
				origin: e
			}));
			a.done = s.includes(Xn), a.lines = s.length, a.length = c, u.length && n.entries(u);
		}
		let u = s.map((e) => ({
			name: e.name,
			segment: cr(e.name)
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
			let { lines: s, length: c } = ur(o), l = [];
			for (let t of s.slice(a.lines)) {
				let n = Jn.exec(t);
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
		let i = await t.folder(Zn, !1);
		if (i) for (let t of await i.list()) {
			if (t.kind !== "file" || Qn.exec(t.name)?.[1] !== this.opts.memberId) continue;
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
			let { lines: c } = ur(s), l = c.slice(a.lines).filter((e) => e && !e.startsWith("h1 "));
			n.parcels.set(t.name, {
				lines: Math.max(a.lines, c.length),
				size: o,
				done: c.includes(Xn)
			}), l.length && r.parcel?.(l.map((t) => ({
				data: t,
				origin: e
			})));
		}
	}
}, fr = 3e4, pr = 3e4, mr = 4194304, hr = 500, gr = 2, _r = 1048576, vr = 10, yr = "The relay turned this room down: the room code doesn't match the one the room was opened with on this relay.";
function br(e) {
	return typeof e == "object" && !!e && "seq" in e && "data" in e && typeof e.seq == "number" && typeof e.data == "string";
}
var xr = (e) => Array.isArray(e) ? e.filter(br) : [];
function Sr(e) {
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
var Cr = (e) => new Promise((t) => setTimeout(t, e));
function wr(e) {
	let t = [], n = [], r = 0;
	for (let i of e) n.length && (r + i.length > mr || n.length >= hr) && (t.push(n), n = [], r = 0), n.push(i), r += i.length;
	return n.length && t.push(n), t;
}
var Tr = class {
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
		for (let t of wr(e)) await this.push(t, null);
	}
	async compact(e, t) {
		if (await this.relayProtocol() < gr) throw Error("This relay can't compact its record: deploy its newer version.");
		let n = wr(e);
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
		if (this.opts.mode === "poll" || !this.socket || !this.connected) throw Error("Passing this on through the relay needs its live connection.");
		if (this.protocol < gr) throw Error("This relay can't pass that on: deploy its newer version.");
		for await (let n of t) {
			for (;;) {
				let e = this.socket;
				if (!e || !this.connected) throw Error("The connection to the relay closed while sending");
				if ((e.bufferedAmount ?? 0) <= _r) break;
				await new Promise((e) => setTimeout(e, vr));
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
		if (!t || !this.connected) throw Error("Not connected to the relay");
		let n = this.nextRef++;
		await new Promise((r, i) => {
			let a = setTimeout(() => {
				this.pending.delete(n), i(/* @__PURE__ */ Error("The relay didn't answer"));
			}, fr);
			this.pending.set(n, {
				resolve: () => {
					clearTimeout(a), r();
				},
				reject: (e) => {
					clearTimeout(a), i(e);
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
		if (e.status === 401) return yr;
		try {
			let t = await e.json();
			if (typeof t == "object" && t && "message" in t && typeof t.message == "string") return t.message;
		} catch {}
		return `The relay answered ${e.status}`;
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
				detail: "Live connections aren't available"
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
			let t = Sr(e.data);
			if (t) {
				if (t.type === "welcome") this.connected = !0, this.retry = this.opts.retryMs[0], n = typeof t.head == "number" ? t.head : 0, this.protocol = typeof t.protocol == "number" ? t.protocol : 1, this.sink?.status({ phase: "live" }), this.pinger && clearInterval(this.pinger), this.pinger = setInterval(() => r.send(JSON.stringify({ type: "ping" })), pr), i();
				else if (t.type === "entries") this.deliver(xr(t.entries)), i();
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
						detail: yr
					})) : e === "room-full" && this.sink?.status({
						phase: "problem",
						detail: "The relay's room is full"
					});
				}
			}
		}), r.addEventListener("close", () => {
			this.socket === r && (this.socket = null), this.connected = !1, this.pinger && clearInterval(this.pinger), this.failPending(/* @__PURE__ */ Error("The connection to the relay closed")), e(), !(this.stopped || this.fatal) && (this.sink?.status({
				phase: "offline",
				detail: "Reconnecting to the relay"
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
					detail: yr
				});
				break;
			}
			if (!i.ok) throw Error(await this.problemOf(i));
			let a = await i.json();
			if (typeof a != "object" || !a) throw Error("The relay sent something unreadable");
			if (("head" in a && typeof a.head == "number" ? a.head : 0) < n) {
				this.reset();
				continue;
			}
			if (this.deliver(xr("entries" in a ? a.entries : [])), "presence" in a && Array.isArray(a.presence)) for (let e of a.presence) typeof e == "object" && e && "member" in e && "data" in e && this.presence(e.member, e.data);
			this.retry = this.opts.retryMs[0], this.sink?.status({ phase: "live" }), "more" in a && a.more === !0 || (t = !1, e());
		} catch (t) {
			if (this.stopped) break;
			this.sink?.status({
				phase: "offline",
				detail: t instanceof Error ? t.message : String(t)
			}), e(), await Cr(this.backoff());
		}
		e();
	}
}, Er = [
	"hello",
	"offer",
	"answer"
], Dr = (e, t) => typeof e == "string" && e.length <= t;
function Or(e) {
	if (typeof e != "object" || !e || Array.isArray(e) || !("v" in e) || e.v !== 1 || !("kind" in e) || e.kind !== "signal") return null;
	let t = "by" in e ? e.by : void 0, n = "to" in e ? e.to : void 0, r = "type" in e ? e.type : void 0, i = "session" in e ? e.session : void 0, a = "peerSession" in e ? e.peerSession : void 0, o = "sdp" in e ? e.sdp : void 0, s = "at" in e ? e.at : void 0;
	if (!Dr(t, 64) || t === "" || !Dr(n, 64) || !Dr(i, 64) || i === "" || !Dr(a, 64) || !Dr(o, 65536) || typeof s != "number" || !Number.isFinite(s)) return null;
	let c = Er.find((e) => e === r);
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
var kr = (e, t) => p(e, t);
async function Ar(e, t, n) {
	let r = Or(await m(e, t));
	return !r || Math.abs(n - r.at) > 3e5 ? null : r;
}
async function jr(e) {
	let t = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e));
	return [...new Uint8Array(t)].map((e) => e.toString(16).padStart(2, "0")).join("");
}
var Mr = (e, t) => jr(`studio-collab/signal/1/${e}/${Math.floor(t / 864e5)}`), Nr = class {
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
}, Pr = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }, { urls: "stun:stun.cloudflare.com:3478" }], Fr = 1048576, Ir = 10;
function Lr(e) {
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
var Rr = () => [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(8))].map((e) => e.toString(16).padStart(2, "0")).join(""), zr = class {
	opts;
	now;
	session = Rr();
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
				if (!e) throw Error("The direct connection closed while sending");
				if ((e.bufferedAmount ?? 0) <= Fr) break;
				await new Promise((e) => setTimeout(e, Ir));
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
		return kr(this.opts.room, {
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
		let t = await Ar(this.opts.room, e, this.now());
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
			let r = Lr(n);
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
}, Br = class {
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
}, Vr = 36e5, Hr = class {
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
		let { room: t, memberId: n, durable: r } = this.opts, i = this.opts.now ?? Date.now, a = new Br(r), o = new Nr([a, ...this.opts.publicBuses]), s = new zr({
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
		let c = await Mr(t.roomId, i());
		o.start(c, (e) => s.receive(e)), this.topicTimer = setInterval(() => {
			Mr(t.roomId, i()).then((e) => {
				e !== c && (c = e, o.retopic(e));
			});
		}, Vr), await r.start({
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
			if (!this.opts.durable.sendParcel) throw Error("There is no way to that teammate now.");
			await this.opts.durable.sendParcel(e, t, n);
		}
	}
	async forgetParcel(e, t) {
		await this.opts.durable.forgetParcel?.(e, t);
	}
	async compact(e, t) {
		if (!this.opts.durable.compact) throw Error("This room's record can't be compacted.");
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
}, Ur = typeof globalThis == "object" && "crypto" in globalThis ? globalThis.crypto : void 0;
//#endregion
//#region ../Studio Collab/node_modules/@noble/hashes/esm/utils.js
function Wr(e) {
	return e instanceof Uint8Array || ArrayBuffer.isView(e) && e.constructor.name === "Uint8Array";
}
function Gr(e) {
	if (!Number.isSafeInteger(e) || e < 0) throw Error("positive integer expected, got " + e);
}
function N(e, ...t) {
	if (!Wr(e)) throw Error("Uint8Array expected");
	if (t.length > 0 && !t.includes(e.length)) throw Error("Uint8Array expected of length " + t + ", got length=" + e.length);
}
function Kr(e) {
	if (typeof e != "function" || typeof e.create != "function") throw Error("Hash should be wrapped by utils.createHasher");
	Gr(e.outputLen), Gr(e.blockLen);
}
function qr(e, t = !0) {
	if (e.destroyed) throw Error("Hash instance has been destroyed");
	if (t && e.finished) throw Error("Hash#digest() has already been called");
}
function Jr(e, t) {
	N(e);
	let n = t.outputLen;
	if (e.length < n) throw Error("digestInto() expects output buffer of length at least " + n);
}
function Yr(...e) {
	for (let t = 0; t < e.length; t++) e[t].fill(0);
}
function Xr(e) {
	return new DataView(e.buffer, e.byteOffset, e.byteLength);
}
function P(e, t) {
	return e << 32 - t | e >>> t;
}
var Zr = typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", Qr = /* @__PURE__ */ Array.from({ length: 256 }, (e, t) => t.toString(16).padStart(2, "0"));
function $r(e) {
	if (N(e), Zr) return e.toHex();
	let t = "";
	for (let n = 0; n < e.length; n++) t += Qr[e[n]];
	return t;
}
var F = {
	_0: 48,
	_9: 57,
	A: 65,
	F: 70,
	a: 97,
	f: 102
};
function ei(e) {
	if (e >= F._0 && e <= F._9) return e - F._0;
	if (e >= F.A && e <= F.F) return e - (F.A - 10);
	if (e >= F.a && e <= F.f) return e - (F.a - 10);
}
function ti(e) {
	if (typeof e != "string") throw Error("hex string expected, got " + typeof e);
	if (Zr) return Uint8Array.fromHex(e);
	let t = e.length, n = t / 2;
	if (t % 2) throw Error("hex string expected, got unpadded hex of length " + t);
	let r = new Uint8Array(n);
	for (let t = 0, i = 0; t < n; t++, i += 2) {
		let n = ei(e.charCodeAt(i)), a = ei(e.charCodeAt(i + 1));
		if (n === void 0 || a === void 0) {
			let t = e[i] + e[i + 1];
			throw Error("hex string expected, got non-hex character \"" + t + "\" at index " + i);
		}
		r[t] = n * 16 + a;
	}
	return r;
}
function ni(e) {
	if (typeof e != "string") throw Error("string expected");
	return new Uint8Array(new TextEncoder().encode(e));
}
function ri(e) {
	return typeof e == "string" && (e = ni(e)), N(e), e;
}
function I(...e) {
	let t = 0;
	for (let n = 0; n < e.length; n++) {
		let r = e[n];
		N(r), t += r.length;
	}
	let n = new Uint8Array(t);
	for (let t = 0, r = 0; t < e.length; t++) {
		let i = e[t];
		n.set(i, r), r += i.length;
	}
	return n;
}
var ii = class {};
function ai(e) {
	let t = (t) => e().update(ri(t)).digest(), n = e();
	return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.create = () => e(), t;
}
function oi(e = 32) {
	if (Ur && typeof Ur.getRandomValues == "function") return Ur.getRandomValues(new Uint8Array(e));
	if (Ur && typeof Ur.randomBytes == "function") return Uint8Array.from(Ur.randomBytes(e));
	throw Error("crypto.getRandomValues must be defined");
}
//#endregion
//#region ../Studio Collab/node_modules/@noble/hashes/esm/_md.js
function si(e, t, n, r) {
	if (typeof e.setBigUint64 == "function") return e.setBigUint64(t, n, r);
	let i = BigInt(32), a = BigInt(4294967295), o = Number(n >> i & a), s = Number(n & a), c = r ? 4 : 0, l = r ? 0 : 4;
	e.setUint32(t + c, o, r), e.setUint32(t + l, s, r);
}
function ci(e, t, n) {
	return e & t ^ ~e & n;
}
function li(e, t, n) {
	return e & t ^ e & n ^ t & n;
}
var ui = class extends ii {
	constructor(e, t, n, r) {
		super(), this.finished = !1, this.length = 0, this.pos = 0, this.destroyed = !1, this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = r, this.buffer = new Uint8Array(e), this.view = Xr(this.buffer);
	}
	update(e) {
		qr(this), e = ri(e), N(e);
		let { view: t, buffer: n, blockLen: r } = this, i = e.length;
		for (let a = 0; a < i;) {
			let o = Math.min(r - this.pos, i - a);
			if (o === r) {
				let t = Xr(e);
				for (; r <= i - a; a += r) this.process(t, a);
			} else n.set(e.subarray(a, a + o), this.pos), this.pos += o, a += o, this.pos === r && (this.process(t, 0), this.pos = 0);
		}
		return this.length += e.length, this.roundClean(), this;
	}
	digestInto(e) {
		qr(this), Jr(e, this), this.finished = !0;
		let { buffer: t, view: n, blockLen: r, isLE: i } = this, { pos: a } = this;
		t[a++] = 128, Yr(this.buffer.subarray(a)), this.padOffset > r - a && (this.process(n, 0), a = 0);
		for (let e = a; e < r; e++) t[e] = 0;
		si(n, r - 8, BigInt(this.length * 8), i), this.process(n, 0);
		let o = Xr(e), s = this.outputLen;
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
}, L = /* @__PURE__ */ Uint32Array.from([
	1779033703,
	3144134277,
	1013904242,
	2773480762,
	1359893119,
	2600822924,
	528734635,
	1541459225
]), di = /* @__PURE__ */ Uint32Array.from([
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
]), R = /* @__PURE__ */ new Uint32Array(64), fi = class extends ui {
	constructor(e = 32) {
		super(64, e, 8, !1), this.A = L[0] | 0, this.B = L[1] | 0, this.C = L[2] | 0, this.D = L[3] | 0, this.E = L[4] | 0, this.F = L[5] | 0, this.G = L[6] | 0, this.H = L[7] | 0;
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
		for (let n = 0; n < 16; n++, t += 4) R[n] = e.getUint32(t, !1);
		for (let e = 16; e < 64; e++) {
			let t = R[e - 15], n = R[e - 2], r = P(t, 7) ^ P(t, 18) ^ t >>> 3, i = P(n, 17) ^ P(n, 19) ^ n >>> 10;
			R[e] = i + R[e - 7] + r + R[e - 16] | 0;
		}
		let { A: n, B: r, C: i, D: a, E: o, F: s, G: c, H: l } = this;
		for (let e = 0; e < 64; e++) {
			let t = P(o, 6) ^ P(o, 11) ^ P(o, 25), u = l + t + ci(o, s, c) + di[e] + R[e] | 0, d = (P(n, 2) ^ P(n, 13) ^ P(n, 22)) + li(n, r, i) | 0;
			l = c, c = s, s = o, o = a + u | 0, a = i, i = r, r = n, n = u + d | 0;
		}
		n = n + this.A | 0, r = r + this.B | 0, i = i + this.C | 0, a = a + this.D | 0, o = o + this.E | 0, s = s + this.F | 0, c = c + this.G | 0, l = l + this.H | 0, this.set(n, r, i, a, o, s, c, l);
	}
	roundClean() {
		Yr(R);
	}
	destroy() {
		this.set(0, 0, 0, 0, 0, 0, 0, 0), Yr(this.buffer);
	}
}, pi = /* @__PURE__ */ ai(() => new fi()), mi = class extends ii {
	constructor(e, t) {
		super(), this.finished = !1, this.destroyed = !1, Kr(e);
		let n = ri(t);
		if (this.iHash = e.create(), typeof this.iHash.update != "function") throw Error("Expected instance of class which extends utils.Hash");
		this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
		let r = this.blockLen, i = new Uint8Array(r);
		i.set(n.length > r ? e.create().update(n).digest() : n);
		for (let e = 0; e < i.length; e++) i[e] ^= 54;
		this.iHash.update(i), this.oHash = e.create();
		for (let e = 0; e < i.length; e++) i[e] ^= 106;
		this.oHash.update(i), Yr(i);
	}
	update(e) {
		return qr(this), this.iHash.update(e), this;
	}
	digestInto(e) {
		qr(this), N(e, this.outputLen), this.finished = !0, this.iHash.digestInto(e), this.oHash.update(e), this.oHash.digestInto(e), this.destroy();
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
}, hi = (e, t, n) => new mi(e, t).update(n).digest();
hi.create = (e, t) => new mi(e, t);
//#endregion
//#region ../Studio Collab/node_modules/@noble/curves/esm/utils.js
var gi = /* @__PURE__ */ BigInt(0), _i = /* @__PURE__ */ BigInt(1);
function vi(e, t = "") {
	if (typeof e != "boolean") {
		let n = t && `"${t}"`;
		throw Error(n + "expected boolean, got type=" + typeof e);
	}
	return e;
}
function z(e, t, n = "") {
	let r = Wr(e), i = e?.length, a = t !== void 0;
	if (!r || a && i !== t) {
		let o = n && `"${n}" `, s = a ? ` of length ${t}` : "", c = r ? `length=${i}` : `type=${typeof e}`;
		throw Error(o + "expected Uint8Array" + s + ", got " + c);
	}
	return e;
}
function yi(e) {
	let t = e.toString(16);
	return t.length & 1 ? "0" + t : t;
}
function bi(e) {
	if (typeof e != "string") throw Error("hex string expected, got " + typeof e);
	return e === "" ? gi : BigInt("0x" + e);
}
function xi(e) {
	return bi($r(e));
}
function Si(e) {
	return N(e), bi($r(Uint8Array.from(e).reverse()));
}
function Ci(e, t) {
	return ti(e.toString(16).padStart(t * 2, "0"));
}
function wi(e, t) {
	return Ci(e, t).reverse();
}
function B(e, t, n) {
	let r;
	if (typeof t == "string") try {
		r = ti(t);
	} catch (t) {
		throw Error(e + " must be hex string or Uint8Array, cause: " + t);
	}
	else if (Wr(t)) r = Uint8Array.from(t);
	else throw Error(e + " must be hex string or Uint8Array");
	let i = r.length;
	if (typeof n == "number" && i !== n) throw Error(e + " of length " + n + " expected, got " + i);
	return r;
}
var Ti = (e) => typeof e == "bigint" && gi <= e;
function Ei(e, t, n) {
	return Ti(e) && Ti(t) && Ti(n) && t <= e && e < n;
}
function Di(e, t, n, r) {
	if (!Ei(t, n, r)) throw Error("expected valid " + e + ": " + n + " <= n < " + r + ", got " + t);
}
function Oi(e) {
	let t = 0;
	for (; e > gi; e >>= _i, t += 1);
	return t;
}
var ki = (e) => (_i << BigInt(e)) - _i;
function Ai(e, t, n) {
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
		return I(...n);
	};
	return (e, t) => {
		c(), u(e);
		let n;
		for (; !(n = t(d()));) u();
		return c(), n;
	};
}
function ji(e, t, n = {}) {
	if (!e || typeof e != "object") throw Error("expected valid options object");
	function r(t, n, r) {
		let i = e[t];
		if (r && i === void 0) return;
		let a = typeof i;
		if (a !== n || i === null) throw Error(`param "${t}" is invalid: expected ${n}, got ${a}`);
	}
	Object.entries(t).forEach(([e, t]) => r(e, t, !1)), Object.entries(n).forEach(([e, t]) => r(e, t, !0));
}
function Mi(e) {
	let t = /* @__PURE__ */ new WeakMap();
	return (n, ...r) => {
		let i = t.get(n);
		if (i !== void 0) return i;
		let a = e(n, ...r);
		return t.set(n, a), a;
	};
}
//#endregion
//#region ../Studio Collab/node_modules/@noble/curves/esm/abstract/modular.js
var V = BigInt(0), H = BigInt(1), U = /* @__PURE__ */ BigInt(2), Ni = /* @__PURE__ */ BigInt(3), Pi = /* @__PURE__ */ BigInt(4), Fi = /* @__PURE__ */ BigInt(5), Ii = /* @__PURE__ */ BigInt(7), Li = /* @__PURE__ */ BigInt(8), Ri = /* @__PURE__ */ BigInt(9), zi = /* @__PURE__ */ BigInt(16);
function W(e, t) {
	let n = e % t;
	return n >= V ? n : t + n;
}
function G(e, t, n) {
	let r = e;
	for (; t-- > V;) r *= r, r %= n;
	return r;
}
function Bi(e, t) {
	if (e === V) throw Error("invert: expected non-zero number");
	if (t <= V) throw Error("invert: expected positive modulus, got " + t);
	let n = W(e, t), r = t, i = V, a = H, o = H, s = V;
	for (; n !== V;) {
		let e = r / n, t = r % n, c = i - o * e, l = a - s * e;
		r = n, n = t, i = o, a = s, o = c, s = l;
	}
	if (r !== H) throw Error("invert: does not exist");
	return W(i, t);
}
function Vi(e, t, n) {
	if (!e.eql(e.sqr(t), n)) throw Error("Cannot find square root");
}
function Hi(e, t) {
	let n = (e.ORDER + H) / Pi, r = e.pow(t, n);
	return Vi(e, r, t), r;
}
function Ui(e, t) {
	let n = (e.ORDER - Fi) / Li, r = e.mul(t, U), i = e.pow(r, n), a = e.mul(t, i), o = e.mul(e.mul(a, U), i), s = e.mul(a, e.sub(o, e.ONE));
	return Vi(e, s, t), s;
}
function Wi(e) {
	let t = $i(e), n = Gi(e), r = n(t, t.neg(t.ONE)), i = n(t, r), a = n(t, t.neg(r)), o = (e + Ii) / zi;
	return (e, t) => {
		let n = e.pow(t, o), s = e.mul(n, r), c = e.mul(n, i), l = e.mul(n, a), u = e.eql(e.sqr(s), t), d = e.eql(e.sqr(c), t);
		n = e.cmov(n, s, u), s = e.cmov(l, c, d);
		let f = e.eql(e.sqr(s), t), p = e.cmov(n, s, f);
		return Vi(e, p, t), p;
	};
}
function Gi(e) {
	if (e < Ni) throw Error("sqrt is not defined for small field");
	let t = e - H, n = 0;
	for (; t % U === V;) t /= U, n++;
	let r = U, i = $i(e);
	for (; Zi(i, r) === 1;) if (r++ > 1e3) throw Error("Cannot find square root: probably non-prime P");
	if (n === 1) return Hi;
	let a = i.pow(r, t), o = (t + H) / U;
	return function(e, r) {
		if (e.is0(r)) return r;
		if (Zi(e, r) !== 1) throw Error("Cannot find square root");
		let i = n, s = e.mul(e.ONE, a), c = e.pow(r, t), l = e.pow(r, o);
		for (; !e.eql(c, e.ONE);) {
			if (e.is0(c)) return e.ZERO;
			let t = 1, n = e.sqr(c);
			for (; !e.eql(n, e.ONE);) if (t++, n = e.sqr(n), t === i) throw Error("Cannot find square root");
			let r = H << BigInt(i - t - 1), a = e.pow(s, r);
			i = t, s = e.sqr(a), c = e.mul(c, s), l = e.mul(l, a);
		}
		return l;
	};
}
function Ki(e) {
	return e % Pi === Ni ? Hi : e % Li === Fi ? Ui : e % zi === Ri ? Wi(e) : Gi(e);
}
var qi = [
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
function Ji(e) {
	return ji(e, qi.reduce((e, t) => (e[t] = "function", e), {
		ORDER: "bigint",
		MASK: "bigint",
		BYTES: "number",
		BITS: "number"
	})), e;
}
function Yi(e, t, n) {
	if (n < V) throw Error("invalid exponent, negatives unsupported");
	if (n === V) return e.ONE;
	if (n === H) return t;
	let r = e.ONE, i = t;
	for (; n > V;) n & H && (r = e.mul(r, i)), i = e.sqr(i), n >>= H;
	return r;
}
function Xi(e, t, n = !1) {
	let r = Array(t.length).fill(n ? e.ZERO : void 0), i = t.reduce((t, n, i) => e.is0(n) ? t : (r[i] = t, e.mul(t, n)), e.ONE), a = e.inv(i);
	return t.reduceRight((t, n, i) => e.is0(n) ? t : (r[i] = e.mul(t, r[i]), e.mul(t, n)), a), r;
}
function Zi(e, t) {
	let n = (e.ORDER - H) / U, r = e.pow(t, n), i = e.eql(r, e.ONE), a = e.eql(r, e.ZERO), o = e.eql(r, e.neg(e.ONE));
	if (!i && !a && !o) throw Error("invalid Legendre symbol result");
	return i ? 1 : a ? 0 : -1;
}
function Qi(e, t) {
	t !== void 0 && Gr(t);
	let n = t === void 0 ? e.toString(2).length : t;
	return {
		nBitLength: n,
		nByteLength: Math.ceil(n / 8)
	};
}
function $i(e, t, n = !1, r = {}) {
	if (e <= V) throw Error("invalid field: expected ORDER > 0, got " + e);
	let i, a, o = !1, s;
	if (typeof t == "object" && t) {
		if (r.sqrt || n) throw Error("cannot specify opts in two arguments");
		let e = t;
		e.BITS && (i = e.BITS), e.sqrt && (a = e.sqrt), typeof e.isLE == "boolean" && (n = e.isLE), typeof e.modFromBytes == "boolean" && (o = e.modFromBytes), s = e.allowedLengths;
	} else typeof t == "number" && (i = t), r.sqrt && (a = r.sqrt);
	let { nBitLength: c, nByteLength: l } = Qi(e, i);
	if (l > 2048) throw Error("invalid field: expected ORDER of <= 2048 bytes");
	let u, d = Object.freeze({
		ORDER: e,
		isLE: n,
		BITS: c,
		BYTES: l,
		MASK: ki(c),
		ZERO: V,
		ONE: H,
		allowedLengths: s,
		create: (t) => W(t, e),
		isValid: (t) => {
			if (typeof t != "bigint") throw Error("invalid field element: expected bigint, got " + typeof t);
			return V <= t && t < e;
		},
		is0: (e) => e === V,
		isValidNot0: (e) => !d.is0(e) && d.isValid(e),
		isOdd: (e) => (e & H) === H,
		neg: (t) => W(-t, e),
		eql: (e, t) => e === t,
		sqr: (t) => W(t * t, e),
		add: (t, n) => W(t + n, e),
		sub: (t, n) => W(t - n, e),
		mul: (t, n) => W(t * n, e),
		pow: (e, t) => Yi(d, e, t),
		div: (t, n) => W(t * Bi(n, e), e),
		sqrN: (e) => e * e,
		addN: (e, t) => e + t,
		subN: (e, t) => e - t,
		mulN: (e, t) => e * t,
		inv: (t) => Bi(t, e),
		sqrt: a || ((t) => (u ||= Ki(e), u(d, t))),
		toBytes: (e) => n ? wi(e, l) : Ci(e, l),
		fromBytes: (t, r = !0) => {
			if (s) {
				if (!s.includes(t.length) || t.length > l) throw Error("Field.fromBytes: expected " + s + " bytes, got " + t.length);
				let e = new Uint8Array(l);
				e.set(t, n ? 0 : e.length - t.length), t = e;
			}
			if (t.length !== l) throw Error("Field.fromBytes: expected " + l + " bytes, got " + t.length);
			let i = n ? Si(t) : xi(t);
			if (o && (i = W(i, e)), !r && !d.isValid(i)) throw Error("invalid field element: outside of range 0..ORDER");
			return i;
		},
		invertBatch: (e) => Xi(d, e),
		cmov: (e, t, n) => n ? t : e
	});
	return Object.freeze(d);
}
function ea(e) {
	if (typeof e != "bigint") throw Error("field order must be bigint");
	let t = e.toString(2).length;
	return Math.ceil(t / 8);
}
function ta(e) {
	let t = ea(e);
	return t + Math.ceil(t / 2);
}
function na(e, t, n = !1) {
	let r = e.length, i = ea(t), a = ta(t);
	if (r < 16 || r < a || r > 1024) throw Error("expected " + a + "-1024 bytes of input, got " + r);
	let o = W(n ? Si(e) : xi(e), t - H) + H;
	return n ? wi(o, i) : Ci(o, i);
}
//#endregion
//#region ../Studio Collab/node_modules/@noble/curves/esm/abstract/curve.js
var ra = BigInt(0), K = BigInt(1);
function ia(e, t) {
	let n = t.negate();
	return e ? n : t;
}
function aa(e, t) {
	let n = Xi(e.Fp, t.map((e) => e.Z));
	return t.map((t, r) => e.fromAffine(t.toAffine(n[r])));
}
function oa(e, t) {
	if (!Number.isSafeInteger(e) || e <= 0 || e > t) throw Error("invalid window size, expected [1.." + t + "], got W=" + e);
}
function sa(e, t) {
	oa(e, t);
	let n = Math.ceil(t / e) + 1, r = 2 ** (e - 1), i = 2 ** e;
	return {
		windows: n,
		windowSize: r,
		mask: ki(e),
		maxNumber: i,
		shiftBy: BigInt(e)
	};
}
function ca(e, t, n) {
	let { windowSize: r, mask: i, maxNumber: a, shiftBy: o } = n, s = Number(e & i), c = e >> o;
	s > r && (s -= a, c += K);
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
function la(e, t) {
	if (!Array.isArray(e)) throw Error("array expected");
	e.forEach((e, n) => {
		if (!(e instanceof t)) throw Error("invalid point at index " + n);
	});
}
function ua(e, t) {
	if (!Array.isArray(e)) throw Error("array of scalars expected");
	e.forEach((e, n) => {
		if (!t.isValid(e)) throw Error("invalid scalar at index " + n);
	});
}
var da = /* @__PURE__ */ new WeakMap(), fa = /* @__PURE__ */ new WeakMap();
function pa(e) {
	return fa.get(e) || 1;
}
function ma(e) {
	if (e !== ra) throw Error("invalid wNAF");
}
var ha = class {
	constructor(e, t) {
		this.BASE = e.BASE, this.ZERO = e.ZERO, this.Fn = e.Fn, this.bits = t;
	}
	_unsafeLadder(e, t, n = this.ZERO) {
		let r = e;
		for (; t > ra;) t & K && (n = n.add(r)), r = r.double(), t >>= K;
		return n;
	}
	precomputeWindow(e, t) {
		let { windows: n, windowSize: r } = sa(t, this.bits), i = [], a = e, o = a;
		for (let e = 0; e < n; e++) {
			o = a, i.push(o);
			for (let e = 1; e < r; e++) o = o.add(a), i.push(o);
			a = o.double();
		}
		return i;
	}
	wNAF(e, t, n) {
		if (!this.Fn.isValid(n)) throw Error("invalid scalar");
		let r = this.ZERO, i = this.BASE, a = sa(e, this.bits);
		for (let e = 0; e < a.windows; e++) {
			let { nextN: o, offset: s, isZero: c, isNeg: l, isNegF: u, offsetF: d } = ca(n, e, a);
			n = o, c ? i = i.add(ia(u, t[d])) : r = r.add(ia(l, t[s]));
		}
		return ma(n), {
			p: r,
			f: i
		};
	}
	wNAFUnsafe(e, t, n, r = this.ZERO) {
		let i = sa(e, this.bits);
		for (let e = 0; e < i.windows && n !== ra; e++) {
			let { nextN: a, offset: o, isZero: s, isNeg: c } = ca(n, e, i);
			if (n = a, !s) {
				let e = t[o];
				r = r.add(c ? e.negate() : e);
			}
		}
		return ma(n), r;
	}
	getPrecomputes(e, t, n) {
		let r = da.get(t);
		return r || (r = this.precomputeWindow(t, e), e !== 1 && (typeof n == "function" && (r = n(r)), da.set(t, r))), r;
	}
	cached(e, t, n) {
		let r = pa(e);
		return this.wNAF(r, this.getPrecomputes(r, e, n), t);
	}
	unsafe(e, t, n, r) {
		let i = pa(e);
		return i === 1 ? this._unsafeLadder(e, t, r) : this.wNAFUnsafe(i, this.getPrecomputes(i, e, n), t, r);
	}
	createCache(e, t) {
		oa(t, this.bits), fa.set(e, t), da.delete(e);
	}
	hasCache(e) {
		return pa(e) !== 1;
	}
};
function ga(e, t, n, r) {
	let i = t, a = e.ZERO, o = e.ZERO;
	for (; n > ra || r > ra;) n & K && (a = a.add(i)), r & K && (o = o.add(i)), i = i.double(), n >>= K, r >>= K;
	return {
		p1: a,
		p2: o
	};
}
function _a(e, t, n, r) {
	la(n, e), ua(r, t);
	let i = n.length, a = r.length;
	if (i !== a) throw Error("arrays of points and scalars must have equal length");
	let o = e.ZERO, s = Oi(BigInt(i)), c = 1;
	s > 12 ? c = s - 3 : s > 4 ? c = s - 2 : s > 0 && (c = 2);
	let l = ki(c), u = Array(Number(l) + 1).fill(o), d = Math.floor((t.BITS - 1) / c) * c, f = o;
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
function va(e, t, n) {
	if (t) {
		if (t.ORDER !== e) throw Error("Field.ORDER must match order: Fp == p, Fn == n");
		return Ji(t), t;
	}
	return $i(e, { isLE: n });
}
function ya(e, t, n = {}, r) {
	if (r === void 0 && (r = e === "edwards"), !t || typeof t != "object") throw Error(`expected valid ${e} CURVE object`);
	for (let e of [
		"p",
		"n",
		"h"
	]) {
		let n = t[e];
		if (!(typeof n == "bigint" && n > ra)) throw Error(`CURVE.${e} must be positive bigint`);
	}
	let i = va(t.p, n.Fp, r), a = va(t.n, n.Fn, r), o = [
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
//#region ../Studio Collab/node_modules/@noble/curves/esm/abstract/weierstrass.js
var ba = (e, t) => (e + (e >= 0 ? t : -t) / Ta) / t;
function xa(e, t, n) {
	let [[r, i], [a, o]] = t, s = ba(o * e, n), c = ba(-i * e, n), l = e - s * r - c * a, u = -s * i - c * o, d = l < J, f = u < J;
	d && (l = -l), f && (u = -u);
	let p = ki(Math.ceil(Oi(n) / 2)) + wa;
	if (l < J || l >= p || u < J || u >= p) throw Error("splitScalar (endomorphism): failed, k=" + e);
	return {
		k1neg: d,
		k1: l,
		k2neg: f,
		k2: u
	};
}
function Sa(e) {
	if (![
		"compact",
		"recovered",
		"der"
	].includes(e)) throw Error("Signature format must be \"compact\", \"recovered\", or \"der\"");
	return e;
}
function Ca(e, t) {
	let n = {};
	for (let r of Object.keys(t)) n[r] = e[r] === void 0 ? t[r] : e[r];
	return vi(n.lowS, "lowS"), vi(n.prehash, "prehash"), n.format !== void 0 && Sa(n.format), n;
}
var q = {
	Err: class extends Error {
		constructor(e = "") {
			super(e);
		}
	},
	_tlv: {
		encode: (e, t) => {
			let { Err: n } = q;
			if (e < 0 || e > 256) throw new n("tlv.encode: wrong tag");
			if (t.length & 1) throw new n("tlv.encode: unpadded data");
			let r = t.length / 2, i = yi(r);
			if (i.length / 2 & 128) throw new n("tlv.encode: long form length too big");
			let a = r > 127 ? yi(i.length / 2 | 128) : "";
			return yi(e) + a + i + t;
		},
		decode(e, t) {
			let { Err: n } = q, r = 0;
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
			let { Err: t } = q;
			if (e < J) throw new t("integer: negative integers are not allowed");
			let n = yi(e);
			if (Number.parseInt(n[0], 16) & 8 && (n = "00" + n), n.length & 1) throw new t("unexpected DER parsing assertion: unpadded hex");
			return n;
		},
		decode(e) {
			let { Err: t } = q;
			if (e[0] & 128) throw new t("invalid signature integer: negative");
			if (e[0] === 0 && !(e[1] & 128)) throw new t("invalid signature integer: unnecessary leading zero");
			return xi(e);
		}
	},
	toSig(e) {
		let { Err: t, _int: n, _tlv: r } = q, i = B("signature", e), { v: a, l: o } = r.decode(48, i);
		if (o.length) throw new t("invalid signature: left bytes after parsing");
		let { v: s, l: c } = r.decode(2, a), { v: l, l: u } = r.decode(2, c);
		if (u.length) throw new t("invalid signature: left bytes after parsing");
		return {
			r: n.decode(s),
			s: n.decode(l)
		};
	},
	hexFromSig(e) {
		let { _tlv: t, _int: n } = q, r = t.encode(2, n.encode(e.r)) + t.encode(2, n.encode(e.s));
		return t.encode(48, r);
	}
}, J = BigInt(0), wa = BigInt(1), Ta = BigInt(2), Ea = BigInt(3), Da = BigInt(4);
function Y(e, t) {
	let { BYTES: n } = e, r;
	if (typeof t == "bigint") r = t;
	else {
		let i = B("private key", t);
		try {
			r = e.fromBytes(i);
		} catch {
			throw Error(`invalid private key: expected ui8a of size ${n}, got ${typeof t}`);
		}
	}
	if (!e.isValidNot0(r)) throw Error("invalid private key: out of range [1..N-1]");
	return r;
}
function Oa(e, t = {}) {
	let n = ya("weierstrass", e, t), { Fp: r, Fn: i } = n, a = n.CURVE, { h: o, n: s } = a;
	ji(t, {}, {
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
	let l = Aa(r, i);
	function u() {
		if (!r.isOdd) throw Error("compression is not supported: Field does not have .isOdd()");
	}
	function d(e, t, n) {
		let { x: i, y: a } = t.toAffine(), o = r.toBytes(i);
		return vi(n, "isCompressed"), n ? (u(), I(ka(!r.isOdd(a)), o)) : I(Uint8Array.of(4), o, r.toBytes(a));
	}
	function f(e) {
		z(e, void 0, "Point");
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
	let _ = r.mul(r.pow(a.a, Ea), Da), v = r.mul(r.sqr(a.b), BigInt(27));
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
		return xa(e, c.basises, i.ORDER);
	}
	let S = Mi((e, t) => {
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
	}), C = Mi((e) => {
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
		return n = new T(r.mul(n.X, e), n.Y, n.Z), t = ia(i, t), n = ia(a, n), t.add(n);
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
			let t = T.fromAffine(m(z(e, void 0, "point")));
			return t.assertValidity(), t;
		}
		static fromHex(e) {
			return T.fromBytes(B("pointHex", e));
		}
		get x() {
			return this.toAffine().x;
		}
		get y() {
			return this.toAffine().y;
		}
		precompute(e = 8, t = !0) {
			return D.createCache(this, e), t || this.multiply(Ea), this;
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
			let { a: e, b: t } = a, n = r.mul(t, Ea), { X: i, Y: o, Z: s } = this, c = r.ZERO, l = r.ZERO, u = r.ZERO, d = r.mul(i, i), f = r.mul(o, o), p = r.mul(s, s), m = r.mul(i, o);
			return m = r.add(m, m), u = r.mul(i, s), u = r.add(u, u), c = r.mul(e, u), l = r.mul(n, p), l = r.add(c, l), c = r.sub(f, l), l = r.add(f, l), l = r.mul(c, l), c = r.mul(m, c), u = r.mul(n, u), p = r.mul(e, p), m = r.sub(d, p), m = r.mul(e, m), m = r.add(m, u), u = r.add(d, d), d = r.add(u, d), d = r.add(d, p), d = r.mul(d, m), l = r.add(l, d), p = r.mul(o, s), p = r.add(p, p), d = r.mul(p, m), c = r.sub(c, d), u = r.mul(p, f), u = r.add(u, u), u = r.add(u, u), new T(c, l, u);
		}
		add(e) {
			b(e);
			let { X: t, Y: n, Z: i } = this, { X: o, Y: s, Z: c } = e, l = r.ZERO, u = r.ZERO, d = r.ZERO, f = a.a, p = r.mul(a.b, Ea), m = r.mul(t, o), h = r.mul(n, s), g = r.mul(i, c), _ = r.add(t, n), v = r.add(o, s);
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
			let r, a, o = (e) => D.cached(this, e, (e) => aa(T, e));
			if (n) {
				let { k1neg: t, k1: i, k2neg: s, k2: c } = x(e), { p: l, f: u } = o(i), { p: d, f } = o(c);
				a = u.add(f), r = w(n.beta, l, d, t, s);
			} else {
				let { p: t, f: n } = o(e);
				r = t, a = n;
			}
			return aa(T, [r, a])[0];
		}
		multiplyUnsafe(e) {
			let { endo: n } = t, r = this;
			if (!i.isValid(e)) throw Error("invalid scalar: out of range");
			if (e === J || r.is0()) return T.ZERO;
			if (e === wa) return r;
			if (D.hasCache(this)) return this.multiply(e);
			if (n) {
				let { k1neg: t, k1: i, k2neg: a, k2: o } = x(e), { p1: s, p2: c } = ga(T, r, i, o);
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
			return o === wa ? !0 : e ? e(T, this) : D.unsafe(this, s).is0();
		}
		clearCofactor() {
			let { clearCofactor: e } = t;
			return o === wa ? this : e ? e(T, this) : this.multiplyUnsafe(o);
		}
		isSmallOrder() {
			return this.multiplyUnsafe(o).is0();
		}
		toBytes(e = !0) {
			return vi(e, "isCompressed"), this.assertValidity(), p(T, this, e);
		}
		toHex(e = !0) {
			return $r(this.toBytes(e));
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
			return aa(T, e);
		}
		static msm(e, t) {
			return _a(T, i, e, t);
		}
		static fromPrivateKey(e) {
			return T.BASE.multiply(Y(i, e));
		}
	}
	T.BASE = new T(a.Gx, a.Gy, r.ONE), T.ZERO = new T(r.ZERO, r.ONE, r.ZERO), T.Fp = r, T.Fn = i;
	let E = i.BITS, D = new ha(T, t.endo ? Math.ceil(E / 2) : E);
	return T.BASE.precompute(8), T;
}
function ka(e) {
	return Uint8Array.of(e ? 2 : 3);
}
function Aa(e, t) {
	return {
		secretKey: t.BYTES,
		publicKey: 1 + e.BYTES,
		publicKeyUncompressed: 1 + 2 * e.BYTES,
		publicKeyHasPrefix: !0,
		signature: 2 * t.BYTES
	};
}
function ja(e, t = {}) {
	let { Fn: n } = e, r = t.randomBytes || oi, i = Object.assign(Aa(e.Fp, n), { seed: ta(n.ORDER) });
	function a(e) {
		try {
			return !!Y(n, e);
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
		return na(z(e, i.seed, "seed"), n.ORDER);
	}
	function c(t, r = !0) {
		return e.BASE.multiply(Y(n, t)).toBytes(r);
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
		let s = B("key", t).length;
		return s === a || s === o;
	}
	function d(t, r, i = !0) {
		if (u(t) === !0) throw Error("first arg must be private key");
		if (u(r) === !1) throw Error("second arg must be public key");
		let a = Y(n, t);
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
			normPrivateKeyToScalar: (e) => Y(n, e),
			precompute(t = 8, n = e.BASE) {
				return n.precompute(t, !1);
			}
		},
		lengths: i
	});
}
function Ma(e, t, n = {}) {
	Kr(t), ji(n, {}, {
		hmac: "function",
		lowS: "boolean",
		randomBytes: "function",
		bits2int: "function",
		bits2int_modN: "function"
	});
	let r = n.randomBytes || oi, i = n.hmac || ((e, ...n) => hi(t, e, I(...n))), { Fp: a, Fn: o } = e, { ORDER: s, BITS: c } = o, { keygen: l, getPublicKey: u, getSharedSecret: d, utils: f, lengths: p } = ja(e, n), m = {
		prehash: !1,
		lowS: typeof n.lowS == "boolean" && n.lowS,
		format: void 0,
		extraEntropy: !1
	}, h = "compact";
	function g(e) {
		return e > s >> wa;
	}
	function _(e, t) {
		if (!o.isValidNot0(t)) throw Error(`invalid signature ${e}: out of range 1..Point.Fn.ORDER`);
		return t;
	}
	function v(e, t) {
		Sa(t);
		let n = p.signature;
		return z(e, t === "compact" ? n : t === "recovered" ? n + 1 : void 0, `${t} signature`);
	}
	class y {
		constructor(e, t, n) {
			this.r = _("r", e), this.s = _("s", t), n != null && (this.recovery = n), Object.freeze(this);
		}
		static fromBytes(e, t = h) {
			v(e, t);
			let n;
			if (t === "der") {
				let { r: t, s: n } = q.toSig(z(e));
				return new y(t, n);
			}
			t === "recovered" && (n = e[0], t = "compact", e = e.subarray(1));
			let r = o.BYTES, i = e.subarray(0, r), a = e.subarray(r, r * 2);
			return new y(o.fromBytes(i), o.fromBytes(a), n);
		}
		static fromHex(e, t) {
			return this.fromBytes(ti(e), t);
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
			if (s * Ta < n && c > 1) throw Error("recovery id is ambiguous for h>1 curve");
			let l = c === 2 || c === 3 ? r + s : r;
			if (!a.isValid(l)) throw Error("recovery id 2 or 3 invalid");
			let u = a.toBytes(l), d = e.fromBytes(I(ka(!(c & 1)), u)), f = o.inv(l), p = x(B("msgHash", t)), m = o.create(-p * f), h = o.create(i * f), g = e.BASE.multiplyUnsafe(m).add(d.multiplyUnsafe(h));
			if (g.is0()) throw Error("point at infinify");
			return g.assertValidity(), g;
		}
		hasHighS() {
			return g(this.s);
		}
		toBytes(e = h) {
			if (Sa(e), e === "der") return ti(q.hexFromSig(this));
			let t = o.toBytes(this.r), n = o.toBytes(this.s);
			if (e === "recovered") {
				if (this.recovery == null) throw Error("recovery bit must be present");
				return I(Uint8Array.of(this.recovery), t, n);
			}
			return I(t, n);
		}
		toHex(e) {
			return $r(this.toBytes(e));
		}
		assertValidity() {}
		static fromCompact(e) {
			return y.fromBytes(B("sig", e), "compact");
		}
		static fromDER(e) {
			return y.fromBytes(B("sig", e), "der");
		}
		normalizeS() {
			return this.hasHighS() ? new y(this.r, o.neg(this.s), this.recovery) : this;
		}
		toDERRawBytes() {
			return this.toBytes("der");
		}
		toDERHex() {
			return $r(this.toBytes("der"));
		}
		toCompactRawBytes() {
			return this.toBytes("compact");
		}
		toCompactHex() {
			return $r(this.toBytes("compact"));
		}
	}
	let b = n.bits2int || function(e) {
		if (e.length > 8192) throw Error("input is too large");
		let t = xi(e), n = e.length * 8 - c;
		return n > 0 ? t >> BigInt(n) : t;
	}, x = n.bits2int_modN || function(e) {
		return o.create(b(e));
	}, S = ki(c);
	function C(e) {
		return Di("num < 2^" + c, e, J, S), o.toBytes(e);
	}
	function w(e, n) {
		return z(e, void 0, "message"), n ? z(t(e), void 0, "prehashed message") : e;
	}
	function T(t, n, i) {
		if (["recovered", "canonical"].some((e) => e in i)) throw Error("sign() legacy options not supported");
		let { lowS: a, prehash: s, extraEntropy: c } = Ca(i, m);
		t = w(t, s);
		let l = x(t), u = Y(o, n), d = [C(u), C(l)];
		if (c != null && c !== !1) {
			let e = c === !0 ? r(p.secretKey) : c;
			d.push(B("extraEntropy", e));
		}
		let f = I(...d), h = l;
		function _(t) {
			let n = b(t);
			if (!o.isValidNot0(n)) return;
			let r = o.inv(n), i = e.BASE.multiply(n).toAffine(), s = o.create(i.x);
			if (s === J) return;
			let c = o.create(r * o.create(h + s * u));
			if (c === J) return;
			let l = (i.x === s ? 0 : 2) | Number(i.y & wa), d = c;
			return a && g(c) && (d = o.neg(c), l ^= 1), new y(s, d, l);
		}
		return {
			seed: f,
			k2sig: _
		};
	}
	function E(e, n, r = {}) {
		e = B("message", e);
		let { seed: a, k2sig: s } = T(e, n, r);
		return Ai(t.outputLen, o.BYTES, i)(a, s);
	}
	function D(e) {
		let t, n = typeof e == "string" || Wr(e), r = !n && typeof e == "object" && !!e && typeof e.r == "bigint" && typeof e.s == "bigint";
		if (!n && !r) throw Error("invalid signature, expected Uint8Array, hex string or Signature instance");
		if (r) t = new y(e.r, e.s);
		else if (n) {
			try {
				t = y.fromBytes(B("sig", e), "der");
			} catch (e) {
				if (!(e instanceof q.Err)) throw e;
			}
			if (!t) try {
				t = y.fromBytes(B("sig", e), "compact");
			} catch {
				return !1;
			}
		}
		return t || !1;
	}
	function ee(t, n, r, i = {}) {
		let { lowS: a, prehash: s, format: c } = Ca(i, m);
		if (r = B("publicKey", r), n = w(B("message", n), s), "strict" in i) throw Error("options.strict was renamed to lowS");
		let l = c === void 0 ? D(t) : y.fromBytes(B("sig", t), c);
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
		let { prehash: r } = Ca(n, m);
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
function Na(e) {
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
			Fn: $i(t.n, {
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
function Pa(e) {
	let { CURVE: t, curveOpts: n } = Na(e), r = {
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
function Fa(e, t) {
	let n = t.Point;
	return Object.assign({}, t, {
		ProjectivePoint: n,
		CURVE: Object.assign({}, e, Qi(n.Fn.ORDER, n.Fn.BITS))
	});
}
function Ia(e) {
	let { CURVE: t, curveOpts: n, hash: r, ecdsaOpts: i } = Pa(e);
	return Fa(e, Ma(Oa(t, n), r, i));
}
//#endregion
//#region ../Studio Collab/node_modules/@noble/curves/esm/_shortw_utils.js
function La(e, t) {
	let n = (t) => Ia({
		...e,
		hash: t
	});
	return {
		...n(t),
		create: n
	};
}
//#endregion
//#region ../Studio Collab/node_modules/@noble/curves/esm/secp256k1.js
var Ra = {
	p: BigInt("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f"),
	n: BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"),
	h: BigInt(1),
	a: BigInt(0),
	b: BigInt(7),
	Gx: BigInt("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"),
	Gy: BigInt("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8")
}, za = {
	beta: BigInt("0x7ae96a2b657c07106e64479eac3434e99cf0497512f58995c1396c28719501ee"),
	basises: [[BigInt("0x3086d221a7d46bcde86c90e49284eb15"), -BigInt("0xe4437ed6010e88286f547fa90abfe4c3")], [BigInt("0x114ca50f7a8e2f3f657c1108d9d44cfd8"), BigInt("0x3086d221a7d46bcde86c90e49284eb15")]]
}, Ba = /* @__PURE__ */ BigInt(0), Va = /* @__PURE__ */ BigInt(1), Ha = /* @__PURE__ */ BigInt(2);
function Ua(e) {
	let t = Ra.p, n = BigInt(3), r = BigInt(6), i = BigInt(11), a = BigInt(22), o = BigInt(23), s = BigInt(44), c = BigInt(88), l = e * e * e % t, u = l * l * e % t, d = G(G(G(u, n, t) * u % t, n, t) * u % t, Ha, t) * l % t, f = G(d, i, t) * d % t, p = G(f, a, t) * f % t, m = G(p, s, t) * p % t, h = G(G(G(G(G(G(m, c, t) * m % t, s, t) * p % t, n, t) * u % t, o, t) * f % t, r, t) * l % t, Ha, t);
	if (!Wa.eql(Wa.sqr(h), e)) throw Error("Cannot find square root");
	return h;
}
var Wa = $i(Ra.p, { sqrt: Ua }), Ga = La({
	...Ra,
	Fp: Wa,
	lowS: !0,
	endo: za
}, pi), Ka = {};
function qa(e, ...t) {
	let n = Ka[e];
	if (n === void 0) {
		let t = pi(ni(e));
		n = I(t, t), Ka[e] = n;
	}
	return pi(I(n, ...t));
}
var Ja = (e) => e.toBytes(!0).slice(1), Ya = Ga.Point, Xa = (e) => e % Ha === Ba;
function Za(e) {
	let { Fn: t, BASE: n } = Ya, r = Y(t, e), i = n.multiply(r);
	return {
		scalar: Xa(i.y) ? r : t.neg(r),
		bytes: Ja(i)
	};
}
function Qa(e) {
	let t = Wa;
	if (!t.isValidNot0(e)) throw Error("invalid x: Fail if x ≥ p");
	let n = t.create(e * e), r = t.create(n * e + BigInt(7)), i = t.sqrt(r);
	Xa(i) || (i = t.neg(i));
	let a = Ya.fromAffine({
		x: e,
		y: i
	});
	return a.assertValidity(), a;
}
var $a = xi;
function eo(...e) {
	return Ya.Fn.create($a(qa("BIP0340/challenge", ...e)));
}
function to(e) {
	return Za(e).bytes;
}
function no(e, t, n = oi(32)) {
	let { Fn: r } = Ya, i = B("message", e), { bytes: a, scalar: o } = Za(t), s = B("auxRand", n, 32), { bytes: c, scalar: l } = Za(qa("BIP0340/nonce", r.toBytes(o ^ $a(qa("BIP0340/aux", s))), a, i)), u = eo(c, a, i), d = /* @__PURE__ */ new Uint8Array(64);
	if (d.set(c, 0), d.set(r.toBytes(r.create(l + u * o)), 32), !ro(d, i, a)) throw Error("sign: Invalid signature produced");
	return d;
}
function ro(e, t, n) {
	let { Fn: r, BASE: i } = Ya, a = B("signature", e, 64), o = B("message", t), s = B("publicKey", n, 32);
	try {
		let e = Qa($a(s)), t = $a(a.subarray(0, 32));
		if (!Ei(t, Va, Ra.p)) return !1;
		let n = $a(a.subarray(32, 64));
		if (!Ei(n, Va, Ra.n)) return !1;
		let c = eo(r.toBytes(t), Ja(e), o), l = i.multiplyUnsafe(n).add(e.multiplyUnsafe(r.neg(c))), { x: u, y: d } = l.toAffine();
		return !(l.is0() || !Xa(d) || u !== t);
	} catch {
		return !1;
	}
}
var io = /* @__PURE__ */ (() => {
	let e = (e = oi(48)) => na(e, Ra.n);
	Ga.utils.randomSecretKey;
	function t(t) {
		let n = e(t);
		return {
			secretKey: n,
			publicKey: to(n)
		};
	}
	return {
		keygen: t,
		getPublicKey: to,
		sign: no,
		verify: ro,
		Point: Ya,
		utils: {
			randomSecretKey: e,
			randomPrivateKey: e,
			taggedHash: qa,
			lift_x: Qa,
			pointToBytes: Ja,
			numberToBytesBE: Ci,
			bytesToNumberBE: xi,
			mod: W
		},
		lengths: {
			secretKey: 32,
			publicKey: 32,
			publicKeyHasPrefix: !1,
			signature: 64,
			seed: 48
		}
	};
})(), ao = pi, oo = 2e4, so = class {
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
		this.queue = [...this.queue.filter((e) => t - e.at < oo), {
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
			for (let e of this.queue) t - e.at < oo && n(e.text);
		}), t.addEventListener("message", (t) => {
			typeof t.data == "string" && this.handlers?.message(e.url, t.data, n);
		}), t.addEventListener("close", () => {
			e.socket === t && (e.socket = null, e.open = !1, this.later(e));
		});
	}
	later(e) {
		this.stopped || (e.timer = setTimeout(() => this.connect(e), e.retryMs), e.retryMs = Math.min(e.retryMs * 2, 6e4));
	}
}, co = 25331, lo = [
	"wss://relay.damus.io",
	"wss://nos.lol",
	"wss://relay.primal.net"
], uo = (e) => [...e].map((e) => e.toString(16).padStart(2, "0")).join("");
function fo(e) {
	return uo(ao(new TextEncoder().encode(JSON.stringify([
		0,
		e.pubkey,
		e.created_at,
		e.kind,
		e.tags,
		e.content
	]))));
}
function po(e, t, n, r, i) {
	let a = uo(io.getPublicKey(e)), o = Math.floor(i / 1e3), s = fo({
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
		sig: uo(io.sign(s, e))
	};
}
function mo(e) {
	return typeof e == "object" && !!e && "pubkey" in e && "kind" in e && "tags" in e && "content" in e && typeof e.pubkey == "string" && typeof e.kind == "number" && Array.isArray(e.tags) && typeof e.content == "string";
}
var ho = class {
	name = "nostr";
	pool;
	secretKey = io.utils.randomPrivateKey();
	pubkey = uo(io.getPublicKey(this.secretKey));
	subId = `sc${Math.random().toString(36).slice(2, 10)}`;
	topic = "";
	constructor(e, t) {
		this.pool = new so(e, t);
	}
	request(e) {
		let t = Math.floor(Date.now() / 1e3) - 60;
		e(JSON.stringify([
			"REQ",
			this.subId,
			{
				kinds: [co],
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
				mo(i) && i.kind === 25331 && i.pubkey !== this.pubkey && i.tags.some((e) => e[0] === "t" && e[1] === this.topic) && t(i.content);
			}
		});
	}
	retopic(e) {
		this.topic = e, this.pool.each((e) => {
			e(JSON.stringify(["CLOSE", this.subId])), this.request(e);
		});
	}
	send(e) {
		let t = po(this.secretKey, co, [["t", this.topic]], e, Date.now());
		this.pool.broadcast(JSON.stringify(["EVENT", t]));
	}
	phase() {
		return this.pool.phase();
	}
	stop() {
		this.pool.stop();
	}
}, go = ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev"], _o = 10, vo = 6e4, yo = (e) => [...crypto.getRandomValues(new Uint8Array(e))].map((e) => "abcdefghijklmnopqrstuvwxyz0123456789"[e % 36]).join("");
function bo(e) {
	let t = "";
	for (let n = 0; n < 40; n += 2) t += String.fromCharCode(parseInt(e.slice(n, n + 2), 16));
	return t;
}
var xo = class {
	name = "tracker";
	pool;
	peerId = yo(20);
	infoHash = "";
	timer = null;
	constructor(e, t) {
		this.pool = new so(e, t);
	}
	announce(e = {}) {
		return JSON.stringify({
			action: "announce",
			info_hash: this.infoHash,
			peer_id: this.peerId,
			uploaded: 0,
			downloaded: 0,
			numwant: _o,
			...e
		});
	}
	start(e, t) {
		this.infoHash = bo(e), this.pool.start({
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
		}), this.timer = setInterval(() => this.pool.each((e) => e(this.announce({ offers: [] }))), vo);
	}
	retopic(e) {
		this.infoHash = bo(e), this.pool.each((e) => e(this.announce({
			event: "started",
			offers: []
		})));
	}
	send(e) {
		let t = Array.from({ length: _o }, () => ({
			offer: {
				type: "offer",
				sdp: e
			},
			offer_id: yo(20)
		}));
		this.pool.broadcast(this.announce({ offers: t }));
	}
	phase() {
		return this.pool.phase();
	}
	stop() {
		this.timer && clearInterval(this.timer), this.pool.stop();
	}
}, So = {
	stage: "",
	collection: "",
	hideOthersEditing: !1,
	assignedToMe: !1
}, Co = /* @__PURE__ */ new Set([
	he,
	ge,
	_e
]);
function wo(e) {
	let t = e.trim().split(/\s+/).filter(Boolean);
	return t.length === 0 ? "?" : (t.length > 1 ? t[0][0] + t[t.length - 1][0] : t[0][0]).toUpperCase();
}
var To = class {
	ports;
	engine = null;
	sync = null;
	branches = null;
	room = null;
	view;
	listeners = /* @__PURE__ */ new Set();
	disposers = [];
	running = Promise.resolve();
	filter = So;
	filterTimer = null;
	lastDevelopPhoto = null;
	founding = !1;
	constructor(e) {
		this.ports = e, this.view = {
			mainWindow: e.isMainWindow,
			profile: xe(e.settings),
			room: Te(e.settings),
			roomId: "",
			phase: "idle",
			problem: "",
			engine: null,
			relayMode: null,
			socketAccess: e.sockets ? "not-allowed" : "unavailable",
			collections: [],
			filter: So,
			realtime: Ne(e.settings),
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
			badgeStage: ke(e, he),
			badgeAssignee: ke(e, ge),
			notesOnPhoto: ke(e, _e)
		};
	}
	namePersonFromProfile(e) {
		let t = xe(this.ports.settings).name;
		t && ke(this.ports.settings, "historyName") && (e ? this.ports.personName() !== t : !this.ports.personName()) && this.ports.setPersonName(t);
	}
	start() {
		this.disposers.push(this.ports.settings.onChange((e) => {
			if (e !== "autoStage" && e !== "trunks") {
				if (Co.has(e)) return this.update({ prefs: this.readPrefs() });
				if (e === "historyName") return this.namePersonFromProfile(!0);
				e === "realtime" ? (this.update({ realtime: Ne(this.ports.settings) }), this.restart()) : this.update({
					profile: xe(this.ports.settings),
					room: Te(this.ports.settings)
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
			collections: e ? Sn(e.state) : [],
			memberId: e?.memberId ?? "",
			team: e && t ? [{
				id: e.memberId,
				name: "You"
			}, ...t.members.map((e) => ({
				id: e.id,
				name: e.name
			}))] : [],
			branches: this.branches?.view() ?? null
		});
		let n = this.filter.collection;
		n && this.engine && En(this.engine.state, n) ? this.setFilter({
			...this.filter,
			collection: ""
		}) : this.filterActive() && !this.filterTimer && (this.filterTimer = setTimeout(() => {
			this.filterTimer = null, this.applyFilter();
		}, 500));
	};
	restart() {
		return this.running = this.running.then(async () => {
			await this.halt();
			let e = Te(this.ports.settings);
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
				make: () => new dr({
					root: r,
					roomId: e.roomId,
					memberId: n,
					pollMs: i
				})
			};
		}
		let r = this.ports.sockets, i = r ? await r.status(we(t.relayUrl)) : "unavailable";
		this.update({ socketAccess: i });
		let a = i === "allowed" ? "socket" : "poll";
		if (a === "poll" && !await this.ports.network.hasAccess(t.relayUrl)) throw Error("Allow the relay's address first: Safelight hasn't been allowed to reach it.");
		return {
			mode: a,
			make: (r) => new Tr({
				baseUrl: t.relayUrl,
				roomId: e.roomId,
				token: e.relayToken,
				memberId: n,
				mode: a,
				fetch: (e, t) => this.ports.network.fetch(e, t),
				openSocket: (e) => this.ports.openSocket(e),
				cursor: r
			})
		};
	}
	async codeOf(e) {
		if (!e.keychain) return e.code;
		let t = await this.ports.secrets?.get(ye), n = t ? c(t) : null;
		if (!n) throw Error("The room code kept in this computer's keychain can't be read. Leave the room and join again with its code.");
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
				throw Error(`Safelight couldn't keep this project's catalogue on this computer, so the room didn't start: ${t}`);
			});
			let t = await d(await this.codeOf(e)), n = De(this.ports.settings, t.roomId), r = await this.transportFor(t, e, n), i = {
				mode: r.mode,
				make: this.withDirect(r.make, t, n)
			}, a = null, o = null, s = new Gn({
				room: t,
				memberId: n,
				name: () => xe(this.ports.settings).name || "Someone",
				transport: i.make,
				store: this.ports.localStore,
				appVersion: this.ports.appVersion,
				onApplied: (e, t) => a?.applied(e, t),
				onLoaded: () => a?.recordOfflineChanges(),
				onParcel: (e, t) => o?.onParcel(e, t)
			}), c = new Ze({
				catalog: this.ports.catalog,
				engine: s,
				stepLabel: (e) => `Studio Collab: ${yt(e.map((e) => s.nameOf(e))) || "the team"}`,
				undoLabel: (e) => e.length === 1 ? `${s.nameOf(e[0])}'s changes` : "changes from the team",
				autoStage: () => Oe(this.ports.settings)
			});
			a = c;
			let l = this.ports.git;
			l && (o = new bn({
				git: l,
				engine: s,
				trunk: {
					get: () => Ae(this.ports.settings, t.roomId),
					set: (e) => je(this.ports.settings, t.roomId, e)
				},
				pause: () => c.pause(),
				resume: () => c.resume(),
				onChange: this.refresh,
				founding: this.founding
			})), this.engine = s, this.sync = a, this.branches = o, this.room = t, this.update({ roomId: t.roomId }), s.subscribe(this.refresh), a.subscribe(this.refresh), this.update({ relayMode: i.mode }), await o?.prepare(), await s.start(), await o?.start(), await a.begin();
			let u = s.caughtUp();
			u && this.ports.notify?.(bt(u.authors.map((e) => s.nameOf(e)), u.photos)), this.whereaboutsChanged(), this.founding = !1, this.update({ phase: "running" }), this.refresh();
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
		let i = Ne(this.ports.settings), a = [...this.ports.iceServers ?? Pr];
		i.turn && a.push({
			urls: i.turn.url,
			username: i.turn.username,
			credential: i.turn.credential
		});
		let o = (e) => this.ports.openSocket(e);
		return (s) => new Hr({
			durable: e(s),
			room: t,
			memberId: n,
			createPeer: r,
			iceServers: a,
			publicBuses: i.publicSignalling ? [new ho(lo, o), new xo(go, o)] : [],
			mesh: this.ports.meshTiming
		});
	}
	setRealtime(e) {
		Pe(this.ports.settings, e);
	}
	whereaboutsChanged() {
		let e = this.ports.whereabouts();
		this.update({ here: e });
		let t = this.engine, n = this.sync;
		if (!t || !n) return;
		let r = e.photoId ? n.keyFor(e.photoId) ?? "" : "";
		t.setPresence({
			role: xe(this.ports.settings).role,
			module: e.module,
			photo: r,
			editing: !!e.developPhotoId && e.developPhotoId === e.photoId
		}), e.developPhotoId !== this.lastDevelopPhoto && (this.lastDevelopPhoto = e.developPhotoId, n.flushDeferred());
	}
	setProfile(e) {
		Se(this.ports.settings, e), this.update({ profile: xe(this.ports.settings) }), this.namePersonFromProfile(!0), this.whereaboutsChanged();
	}
	async createRoom(e) {
		let t = s();
		this.founding = !0;
		try {
			await this.joinRoom(t, e);
		} catch (e) {
			throw this.founding = !1, e;
		}
		return t;
	}
	async joinRoom(e, t) {
		let n = c(e);
		if (!n) throw Error("That isn't a room code: it starts with slc1- and is 48 characters long.");
		let r = this.ports.projectKey();
		if (!r) throw Error("Open the shoot's folder first: the room follows the project it was joined in.");
		let i = this.ports.secrets, a = !!i && await i.available();
		i && a && await i.set(ye, n), Ee(this.ports.settings, {
			code: a ? "" : n,
			keychain: a,
			project: r,
			...t
		}), await this.restart();
	}
	async leaveRoom() {
		let e = this.room, t = Te(this.ports.settings);
		Ee(this.ports.settings, null), t?.keychain && await this.ports.secrets?.delete(ye), await this.restart(), e && await this.ports.localStore.remove(e.roomId);
	}
	async useOpenProject() {
		let e = Te(this.ports.settings), t = this.ports.projectKey();
		e && t && (Ee(this.ports.settings, {
			...e,
			project: t
		}), await this.restart());
	}
	pickFolder() {
		return this.ports.pickFolder(null);
	}
	autoStage() {
		return Oe(this.ports.settings);
	}
	setAutoStage(e) {
		this.ports.settings.set(de, e), this.update({});
	}
	async copyCode() {
		let e = Te(this.ports.settings);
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
			n = await t.requestAccess(we(e));
		} catch (e) {
			return this.update({ problem: e instanceof Error ? e.message : String(e) }), "not-allowed";
		}
		return this.update({ socketAccess: n }), n === "allowed" && await this.restart(), n;
	}
	photoInfo(e) {
		let t = this.sync, n = this.engine;
		if (!t || !n) return null;
		let r = t.keyFor(e), i = n.view().members, a = i.filter((e) => e.fresh && r && e.photo === r), o = t.deferred.has(e), s = o ? t.editAuthor(e) : void 0, c = Dt(t.value(e, "assignee"));
		return {
			assignee: c,
			assigneeName: c ? c === n.memberId ? "you" : n.nameOf(c) : "",
			stage: t.stageOf(e),
			editedBy: a.filter((e) => e.editing).map((e) => e.name),
			viewedBy: a.filter((e) => !e.editing).map((e) => e.name),
			waitingEdit: o,
			waitingEditBy: i.find((e) => e.id === s)?.name ?? "Someone",
			tooBig: t.oversized.has(e),
			collections: Sn(n.state).filter((n) => On(t, e, n.id)).map((e) => e.id)
		};
	}
	nameOf(e) {
		let t = this.engine;
		return t ? e === t.memberId ? "You" : t.nameOf(e) : "Someone";
	}
	photoNameFor(e) {
		return ht(e);
	}
	assign(e, t, n) {
		let r = this.sync;
		r?.recordFor(e, (e, i) => Et(e, t, n, r.stageOf(i)));
	}
	stageBadge(e) {
		return this.sync && this.view.phase === "running" ? this.sync.stageOf(e) : null;
	}
	assigneeBadge(e) {
		let t = this.sync, n = this.engine;
		if (!t || !n || this.view.phase !== "running") return "";
		let r = Dt(t.value(e, "assignee"));
		return r ? r === n.memberId ? "you" : n.nameOf(r) : "";
	}
	notesFor(e) {
		let t = this.sync;
		if (!t) return [];
		let n = t.photoAuthors(e, "n/");
		return Bt(t.photoFields(e, "n/"), (e) => n[e]);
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
			let { id: a, change: o } = Vt(i, {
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
		r && n.trim() && this.sync?.recordFor([e], (e) => [Ht(e, t, n, r.memberId, Date.now())]);
	}
	resolveNote(e, t, n) {
		this.sync?.recordFor([e], (e) => [Ut(e, t, n)]);
	}
	deleteNote(e, t) {
		let n = this.notesFor(e).find((e) => e.id === t);
		n && this.sync?.recordFor([e], (e) => Wt(e, n)), this.view.selectedNote === t && this.update({ selectedNote: "" });
	}
	activity(e) {
		let t = this.engine;
		if (!t) return [];
		let n = new Map(Sn(t.state).map((e) => [e.id, e.name])), r = {
			me: t.memberId,
			nameOf: (e) => t.nameOf(e),
			collectionName: (e) => n.get(e),
			branchName: (e) => {
				let n = t.state.value(e, "name");
				return typeof n == "string" ? n : void 0;
			}
		}, i = [];
		for (let n of ft(t.activity())) {
			if (i.length >= e) break;
			let t = xt(n, r);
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
			this.update({ branchNote: Jt(e) });
		}
		return this.refresh(), r;
	}
	followCurrentBranch = () => this.branch((e) => e.followCurrent());
	startHistory = () => this.branch((e) => e.startHistory());
	shareBranch = (e) => this.branch((t) => t.share(e), ({ saved: t }) => t ? `Shared ${e}, with your unsaved changes to ${t} ${t === 1 ? "photo" : "photos"} saved first.` : `Shared ${e} as last saved.`);
	updateBranch = (e, t) => this.branch((t) => t.update(e), (e) => e ? `Saved and shared your changes to ${e} ${e === 1 ? "photo" : "photos"} on ${t}.` : `${t} was already up to date.`);
	unshareBranch = (e) => this.branch(async (t) => t.unshare(e));
	fetchBranch = (e) => this.branch((t) => t.fetch(e));
	tryBranch = (e) => this.branch((t) => t.tryBranch(e));
	newBranch = (e) => this.branch((t) => t.newBranch(e.trim()));
	saveBranch = (e) => this.branch((t) => t.save(e.trim()), () => "Saved to the branch.");
	backToRoom = () => this.branch((e) => e.backToRoom());
	mergeBranch = (e) => this.branch((t) => t.merge(e), (e) => {
		let t = [e.kind === "up-to-date" ? "Nothing to merge: you have all of it." : `Merged: ${e.restored.length} ${e.restored.length === 1 ? "photo" : "photos"} changed.`];
		return e.conflicts.length && t.push(`${e.conflicts.length} ${e.conflicts.length === 1 ? "setting" : "settings"} changed on both sides kept the newer change.`), e.notInCatalogue.length && t.push(`${e.notInCatalogue.length} ${e.notInCatalogue.length === 1 ? "photo isn't" : "photos aren't"} in this catalogue under the same id and stayed as they were.`), t.join(" ");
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
		return this.engine && e.trim() ? Cn(this.engine, e) : null;
	}
	renameCollection(e, t) {
		this.engine && t.trim() && wn(this.engine, e, t);
	}
	deleteCollection(e) {
		this.engine && Tn(this.engine, e), this.filter.collection === e && this.setFilter({
			...this.filter,
			collection: ""
		});
	}
	setInCollection(e, t, n) {
		this.engine && this.sync && Dn(this.sync, this.engine, e, t, n);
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
		this.ports.setGridFilter((t) => !(a && Dt(e.value(t, "assignee")) !== s || n && e.stageOf(t) !== n || r && !On(e, t, r) || i && o.has(e.keyFor(t) ?? "")));
	}
}, Eo = "studio-collab", Do = "rooms";
function Oo(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
function ko(e) {
	return typeof e == "object" && !!e && "state" in e && "cursor" in e && "outbox" in e && "seq" in e && "clock" in e && typeof e.cursor == "number" && Array.isArray(e.outbox) && typeof e.seq == "number" && typeof e.clock == "number";
}
function Ao(e = indexedDB) {
	let t = null, n = () => {
		if (!t) {
			let n = e.open(Eo, 1);
			n.onupgradeneeded = () => n.result.createObjectStore(Do), t = Oo(n);
		}
		return t;
	}, r = async (e) => (await n()).transaction(Do, e).objectStore(Do);
	return {
		async load(e) {
			let t = await Oo((await r("readonly")).get(e));
			return ko(t) ? t : null;
		},
		async save(e, t) {
			await Oo((await r("readwrite")).put(t, e));
		},
		async remove(e) {
			await Oo((await r("readwrite")).delete(e));
		}
	};
}
//#endregion
//#region src/transport/folder-like.ts
var jo = (e) => e instanceof Error && (e.name === "NotFoundError" || /ENOENT|not found|no such file/i.test(e.message));
function Mo(e) {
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
			return !n && !(await this.list()).some((e) => e.name === t && e.kind === "directory") ? null : Mo(await e.getDirectoryHandle(t, { create: n }));
		},
		async readText(t) {
			try {
				return await (await (await e.getFileHandle(t)).getFile()).text();
			} catch (e) {
				if (jo(e)) return null;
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
				if (jo(e)) return null;
				throw e;
			}
		},
		async remove(t) {
			try {
				await e.removeEntry(t);
			} catch (e) {
				if (!jo(e)) throw e;
			}
		}
	};
}
//#endregion
//#region src/realtime/rtc-adapter.ts
function No(e) {
	return typeof e == "object" && !!e && "send" in e && "close" in e && "addEventListener" in e && "readyState" in e && typeof e.send == "function" && typeof e.addEventListener == "function";
}
function Po(e) {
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
function Fo(e) {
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
		createDataChannel: (t, n) => Po(e.createDataChannel(t, n)),
		createOffer: () => e.createOffer(),
		createAnswer: () => e.createAnswer(),
		setLocalDescription: (t) => e.setLocalDescription(t),
		setRemoteDescription: (t) => e.setRemoteDescription(t),
		close: () => e.close(),
		on: (t, n) => e.addEventListener(t, () => n()),
		onChannel: (t) => e.addEventListener("datachannel", (e) => {
			let n = "channel" in e ? e.channel : null;
			No(n) && t(Po(n));
		})
	};
}
//#endregion
//#region src/app/host-ports.ts
var Io = "1.1.0", Lo = `${O}.filter`, Ro = `${O}-room`, zo = {
	gone: "The room's folder isn't there: its drive or share may not be connected.",
	unwritable: "Safelight can't write into the room's folder.",
	unknown: "Safelight doesn't know the room's folder any more. Choose it again."
};
function Bo(e, t) {
	let { useCatalogStore: n, useUIStore: r, useProjectStore: i } = e.stores, a = () => {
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
			editingPhotoId: () => a().developPhotoId,
			editedAt: (t) => e.catalog.editedAt(t),
			groupUndo: (t, n) => e.catalog.groupUndo(t, n),
			bagDefault: (t) => e.params.get(t)?.default,
			isComputed: (t) => e.params.get(t)?.computed === !0
		},
		whereabouts: a,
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
			let n = await e.project.pickKeptDirectory(Ro, t);
			return n ? {
				token: n.token,
				label: e.project.pathOf(n.folder) ?? n.folder.name
			} : null;
		},
		openFolder: async (t) => {
			let n = await e.project.openKeptDirectory(t);
			return "folder" in n ? Mo(n.folder) : zo[n.problem];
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
		createPeer: typeof RTCPeerConnection == "function" ? (e) => Fo(new RTCPeerConnection(e)) : null,
		localStore: Ao(),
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
			id: Lo,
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
		appVersion: Io,
		isMainWindow: e.navigation.ownModule() === null,
		onWindowClose: (e) => (window.addEventListener("beforeunload", e), () => window.removeEventListener("beforeunload", e))
	};
}
//#endregion
//#region src/rt.ts
var X, Z, Q, $;
function Vo(e, t, n, r) {
	X = e, Z = t, Q = n, $ = r;
}
//#endregion
//#region src/ui/format.ts
var Ho = {
	shooter: "Shooter",
	culler: "Culler",
	editor: "Editor",
	exporter: "Exporter"
}, Uo = {
	shot: "Shot",
	culled: "Culled",
	edited: "Edited",
	exported: "Exported"
}, Wo = {
	shot: "Sh",
	culled: "Cu",
	edited: "Ed",
	exported: "Ex"
}, Go = {
	culling: "culling",
	editing: "editing",
	export: "export"
};
function Ko(e, t) {
	if (e === null) return "not yet";
	let n = Math.max(0, Math.round((t - e) / 1e3));
	if (n < 5) return "just now";
	if (n < 90) return `${n} s ago`;
	let r = Math.floor(n / 60);
	return r < 90 ? `${r} min ago` : `${Math.floor(r / 60)} h ago`;
}
function qo(e) {
	let t = Math.round(e / 6e4);
	return t < 90 ? `${t} min` : `${Math.round(t / 60)} h`;
}
function Jo(e) {
	if (e.link === "direct") return e.rttMs === null ? "direct" : `direct, ${e.rttMs} ms`;
	let t = e.link === "relay" ? "relay" : "via folder, slower";
	return e.connecting ? `${t} (connecting directly…)` : t;
}
function Yo(e) {
	if (e.link === "direct") return `Connected directly to ${e.name}: changes arrive at once.`;
	let t = e.link === "relay" ? "the relay" : "the shared folder";
	return e.connecting ? `Trying to connect directly to ${e.name}. Until then, changes go through ${t}, which is slower.` : e.directFailed ? `Couldn't connect directly to ${e.name}: a firewall or the network between you may block it. Changes go through ${t}, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.` : `Not connected directly to ${e.name}: changes go through ${t}, which is slower.`;
}
function Xo(e) {
	let t = e.branch ?? "an older snapshot", n = `Back to the room switches to ${e.trunk}, and the room's changes are written over what this shows.`;
	return e.pausedBy === "elsewhere" ? {
		text: `Another program moved this shoot to ${t}: changes here and the room's wait until you go back.`,
		title: `This window didn't switch it: another program moved its project history. ${n}`
	} : e.pausedBy === "launch" ? {
		text: `On ${t}, not the room's branch: changes here and the room's wait until you go back.`,
		title: `The shoot opened on ${t}. ${n}`
	} : {
		text: `On ${t}: your changes stay on it, and the room's wait until you go back.`,
		title: n
	};
}
function Zo(e, t, n) {
	let r = e.replies.at(-1), i = e.replies.length, a = r ? `${i > 1 ? `${i} replies · ` : ""}${t(r.by)}: ${r.text}` : "", o = e.done ? e.resolvedBy ? `${t(e.resolvedBy)} resolved it` : "Resolved" : "";
	return {
		detail: [
			`${t(e.by)}, ${Ko(e.at, n)}`,
			a,
			o
		].filter(Boolean).join(" · "),
		title: [
			e.text,
			...e.replies.map((e) => `${t(e.by)}: ${e.text}`),
			o
		].filter(Boolean).join("\n")
	};
}
function Qo(e, t, n) {
	return t ? "editing" : e === "library" ? n === "culler" || n === "" ? "culling" : "browsing" : e === "develop" ? "looking at" : e ? `in ${e}` : "here";
}
//#endregion
//#region src/ui/Badges.tsx
function $o(e, t) {
	return X.useSyncExternalStore(Q.subscribe, () => t(e));
}
function es(e) {
	let t = Q.getView().prefs.badgeStage ? Q.stageBadge(e) : null;
	return t && t !== "shot" ? t : "";
}
function ts(e) {
	return Q.getView().prefs.badgeAssignee ? Q.assigneeBadge(e) : "";
}
function ns({ photo: e }) {
	let t = $o(e.id, es), { ThumbnailBadge: n } = $.components;
	return t ? /* @__PURE__ */ X.createElement(n, {
		title: `Stage: ${Uo[t]}`,
		short: Wo[t]
	}, Uo[t]) : null;
}
function rs({ photo: e }) {
	let t = $o(e.id, ts), n = X.useSyncExternalStore(Q.subscribe, () => t === "you" ? Q.getView().profile.name : ""), { ThumbnailBadge: r } = $.components;
	if (!t) return null;
	let i = wo(t === "you" ? n || "You" : t);
	return /* @__PURE__ */ X.createElement(r, {
		title: `Assigned to ${t}`,
		short: i.length > 1 ? i[0] : void 0
	}, i);
}
//#endregion
//#region src/ui/Setup.tsx
function is() {
	let { Button: e, Field: t, SegmentedControl: n, Stack: r, Text: i, TextInput: a } = Z, [o, s] = X.useState("create"), [c, l] = X.useState("folder"), [u, d] = X.useState(""), [f, p] = X.useState(null), [m, h] = X.useState(""), [g, _] = X.useState(!1), [v, y] = X.useState(!1), [b, x] = X.useState(""), S = Ce(m), C = c === "folder" ? f && {
		transport: "folder",
		folderToken: f.token,
		folderLabel: f.label
	} : S && g ? {
		transport: "relay",
		relayUrl: S
	} : null, w = async (e) => {
		y(!0), x("");
		try {
			await e();
		} catch (e) {
			x(e instanceof Error ? e.message : String(e));
		} finally {
			y(!1);
		}
	}, T = () => w(async () => {
		C && (o === "create" ? await Q.createRoom(C) : await Q.joinRoom(u, C));
	});
	return /* @__PURE__ */ X.createElement(r, { gap: 10 }, /* @__PURE__ */ X.createElement(n, {
		value: o,
		onChange: (e) => s(e === "join" ? "join" : "create"),
		options: [{
			value: "create",
			label: "Create a room"
		}, {
			value: "join",
			label: "Join a room"
		}]
	}), o === "join" && /* @__PURE__ */ X.createElement(t, { label: "Room code" }, /* @__PURE__ */ X.createElement(a, {
		value: u,
		onChange: d,
		placeholder: "slc1-…",
		"aria-label": "Room code",
		title: "Ask whoever made the room for its code."
	})), /* @__PURE__ */ X.createElement(t, { label: "Shared through" }, /* @__PURE__ */ X.createElement(n, {
		value: c,
		onChange: (e) => l(e === "relay" ? "relay" : "folder"),
		options: [{
			value: "folder",
			label: "Shared folder"
		}, {
			value: "relay",
			label: "Relay"
		}]
	})), c === "folder" ? /* @__PURE__ */ X.createElement(t, { label: "Folder" }, /* @__PURE__ */ X.createElement(e, {
		full: !0,
		title: "A folder Google Drive, OneDrive, Dropbox, Syncthing or your NAS keeps the same on every computer. Everyone picks their own copy of it. It keeps the room's record; teammates also connect directly, so changes usually arrive at once.",
		onClick: () => void w(async () => p(await Q.pickFolder() ?? f))
	}, f ? f.label : "Choose folder…")) : /* @__PURE__ */ X.createElement(t, { label: "Relay address" }, /* @__PURE__ */ X.createElement(r, { gap: 6 }, /* @__PURE__ */ X.createElement(a, {
		value: m,
		onChange: (e) => {
			h(e), _(!1);
		},
		placeholder: "https://relay.your-studio.com",
		"aria-label": "Relay address",
		title: "The relay your studio runs (see the extension's README). Changes arrive within a second or two."
	}), /* @__PURE__ */ X.createElement(e, {
		disabled: !S || v,
		onClick: () => void w(async () => {
			S && _(await Q.allowRelay(S));
		})
	}, g ? "Address allowed" : "Allow address"), m && !S && /* @__PURE__ */ X.createElement(i, {
		size: "xs",
		tone: "danger"
	}, "The address must start with https://"))), /* @__PURE__ */ X.createElement(e, {
		variant: "primary",
		full: !0,
		disabled: !C || v || o === "join" && !u.trim(),
		title: "Everyone may open the same shoot folder. Each computer keeps its own catalogue and project history for it, so only the photos are shared and the room carries the team's changes. Safelight copies what the project's catalogue holds to this computer first.",
		onClick: () => void T()
	}, o === "create" ? "Create room" : "Join room"), b && /* @__PURE__ */ X.createElement(i, { tone: "danger" }, b));
}
//#endregion
//#region src/ui/Activity.tsx
var as = 12;
function os({ label: e, detail: t }) {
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
function ss({ now: e }) {
	let { Button: t, List: n, ListRow: r, Section: i, Stack: a, Text: o } = Z, [s, c] = X.useState(as), l = Q.activity(s + 1);
	return /* @__PURE__ */ X.createElement(i, { title: "Activity" }, l.length === 0 ? /* @__PURE__ */ X.createElement(o, {
		size: "xs",
		tone: "muted"
	}, "No changes yet.") : /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement(n, { ariaLabel: "Activity" }, l.slice(0, s).map((t) => {
		let n = `${t.where ? `${t.where}: ` : ""}${t.who} ${t.what}`, i = Q.photoIdsFor(t.photos).length;
		return i === 0 ? /* @__PURE__ */ X.createElement(os, {
			key: t.key,
			label: n,
			detail: Ko(t.at, e)
		}) : /* @__PURE__ */ X.createElement(r, {
			key: t.key,
			label: n,
			detail: Ko(t.at, e),
			title: `${n}. ${i === 1 ? "Click to open the photo." : "Click to select them."}`,
			onClick: () => Q.openPhotos(t.photos)
		});
	})), l.length > s && /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "ghost",
		onClick: () => c(s + 24)
	}, "Show more")));
}
//#endregion
//#region src/ui/Branches.tsx
function cs(e) {
	let t = e.mine ? "yours" : e.ownerName;
	return e.state === "asking" ? `${t}, asking…` : e.state === "receiving" ? `${t}, receiving…` : e.state === "failed" ? `${t}, couldn't get it` : e.merged ? `${t}, merged` : t;
}
function ls({ view: e }) {
	let { Button: t, List: n, ListRow: r, Row: i, Section: a, Select: o, Stack: s, Text: c, TextInput: l } = Z, [u, d] = X.useState(""), [f, p] = X.useState(""), m = e.branches;
	if (!m?.available) return null;
	let h = m.shared.some((e) => e.state === "asking" || e.state === "receiving"), g = !!m.working || h, _ = Xt(m.readOnly), v = g || !!_, y = (e) => _ || e, b = m.local.filter((e) => !e.shared && e.name !== m.trunk).map((e) => e.name), x = b.includes(u) ? u : b[0] ?? "", S = m.paused ? Xo(m) : null;
	return /* @__PURE__ */ X.createElement(a, { title: "Branches" }, /* @__PURE__ */ X.createElement(s, { gap: 6 }, m.initialized ? /* @__PURE__ */ X.createElement(X.Fragment, null, m.trunkMissing ? /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "warning"
	}, "The room's branch, ", m.trunk, ", isn't in this history any more."), m.branch && /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: g,
		title: `Let the room follow ${m.branch}; the room's changes are written over what it shows`,
		onClick: () => void Q.followCurrentBranch()
	}, "Follow ", m.branch)) : S ? /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary",
		title: S.title
	}, S.text) : /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, "On ", m.branch ?? m.trunk, ", the branch the room follows."), m.paused && !m.trunkMissing && /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: v,
		title: y("Commit the look on this branch"),
		onClick: () => void Q.saveBranch("")
	}, "Save"), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "primary",
		disabled: v || !m.trunk,
		title: y(`Switch back to ${m.trunk}; the room's changes are written over what this branch shows`),
		onClick: () => void Q.backToRoom()
	}, "Back to the room")), m.shared.length > 0 && /* @__PURE__ */ X.createElement(n, { ariaLabel: "Shared branches" }, m.shared.map((e) => /* @__PURE__ */ X.createElement(r, {
		key: e.id,
		label: e.name,
		detail: e.unsaved > 0 ? `${cs(e)}, unsaved changes` : cs(e),
		title: e.problem || (e.mine ? "A branch you share" : `Shared by ${e.ownerName}`),
		actions: e.mine ? e.unsaved > 0 ? [{
			label: `Update ${e.name}`,
			icon: "Update",
			title: y(`${e.unsaved} ${e.unsaved === 1 ? "photo has" : "photos have"} changes teammates don't have yet: save them to the branch and share them`),
			disabled: v,
			onClick: () => void Q.updateBranch(e.id, e.name)
		}] : [] : [{
			label: `Try ${e.name}`,
			icon: "Try",
			title: y("Open it on a branch of your own; sync with the room pauses until you go back"),
			disabled: v,
			onClick: () => void Q.tryBranch(e.id)
		}, ...e.merged ? [] : [{
			label: `Merge ${e.name}`,
			icon: "Merge",
			title: y(`Merge it into ${m.branch ?? "the branch you're on"}`),
			disabled: v,
			onClick: () => void Z.confirmDialog({
				title: "Merge branch",
				message: `Merge ${e.name} from ${e.ownerName} into ${m.branch ?? "the branch you're on"}?${m.paused ? "" : " What it changes reaches the room as your changes."}`,
				confirmLabel: "Merge"
			}).then((t) => t ? Q.mergeBranch(e.id) : void 0)
		}]],
		onRemove: e.mine ? () => void Q.unshareBranch(e.id) : void 0,
		removeLabel: `Stop sharing ${e.name}`
	}))), b.length > 0 && /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(o, {
		value: x,
		onChange: d,
		options: b.map((e) => ({
			value: e,
			label: e
		})),
		ariaLabel: "Branch to share"
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: g || !x,
		title: "Let the room fetch, try and merge this branch; changes not yet saved on it are saved first",
		onClick: () => void Q.shareBranch(x)
	}, "Share")), /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(l, {
		value: f,
		onChange: p,
		placeholder: "New branch",
		"aria-label": "New branch name"
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: v || !f.trim(),
		title: y("Start a branch from here, to work on a look apart from the room"),
		onClick: () => void Q.newBranch(f).then((e) => e && p(""))
	}, "Start"))) : /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: v,
		title: y("Keep a history of this project's edits, which branches are made from and shared"),
		onClick: () => void Q.startHistory()
	}, "Start project history"), m.working && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary"
	}, m.working, "…"), (e.branchNote || m.problem) && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "secondary",
		selectable: !0
	}, e.branchNote || m.problem)));
}
//#endregion
//#region src/ui/Notes.tsx
function us({ notes: e, toScreen: t }) {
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
function ds() {
	let e = X.useSyncExternalStore(Q.subscribe, Q.getView), t = e.phase === "running" ? e.here.developPhotoId : null;
	return {
		photoId: t,
		notes: t ? Q.notesFor(t) : [],
		view: e
	};
}
function fs() {
	let e = $.develop.useDevelopOverlay(), t = $.develop.useCanvasToolHeld(), { photoId: n, notes: r, view: i } = ds();
	return t || !n || !i.prefs.notesOnPhoto || !e.toScreen ? null : /* @__PURE__ */ X.createElement("div", { style: {
		position: "absolute",
		inset: 0,
		overflow: "hidden",
		pointerEvents: "none"
	} }, /* @__PURE__ */ X.createElement(us, {
		notes: r,
		toScreen: e.toScreen
	}));
}
function ps() {
	let e = $.develop.useDevelopOverlay(), { photoId: t, notes: n } = ds(), r = X.useRef(null), { toScreen: i, toImage: a } = e;
	return !t || !i || !a ? null : /* @__PURE__ */ X.createElement("div", {
		ref: r,
		style: {
			position: "absolute",
			inset: 0,
			overflow: "hidden"
		}
	}, /* @__PURE__ */ X.createElement("div", {
		"data-note-surface": "",
		title: "Click where the note belongs",
		style: {
			position: "absolute",
			inset: 0,
			cursor: $.cursors.resolve("crosshair"),
			touchAction: "none"
		},
		onPointerDown: (e) => {
			if (e.button !== 0 || !r.current) return;
			let t = $.develop.framePoint(r.current, e.clientX, e.clientY), n = a(t.x, t.y);
			n.x < 0 || n.x > 1 || n.y < 0 || n.y > 1 || (e.preventDefault(), e.stopPropagation(), Q.placeNote(n.x, n.y), $.develop.setCanvasTool(null));
		}
	}), /* @__PURE__ */ X.createElement(us, {
		notes: n,
		toScreen: i
	}));
}
var ms = {
	overlay: ps,
	zoomable: !0,
	onEscape: () => Q.cancelNote()
};
function hs({ note: e, n: t, photoId: n }) {
	let { Button: r, Row: i, Stack: a, Text: o, TextInput: s, tokens: c } = Z, [l, u] = X.useState(""), d = () => {
		Q.replyToNote(n, e.id, l), u("");
	};
	return /* @__PURE__ */ X.createElement("div", { style: {
		padding: "2px 0 2px 8px",
		borderLeft: `2px solid ${c.accent}`
	} }, /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement(o, { selectable: !0 }, e.text), e.replies.map((e) => /* @__PURE__ */ X.createElement(o, {
		key: e.id,
		size: "xs",
		tone: "secondary",
		selectable: !0
	}, Q.nameOf(e.by), ": ", e.text)), /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(s, {
		value: l,
		onChange: u,
		onKeyDown: (e) => {
			e.key === "Enter" && d();
		},
		placeholder: "Reply",
		"aria-label": `Reply to note ${t}`
	})), /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		disabled: !l.trim(),
		onClick: d
	}, "Reply"))));
}
function gs({ view: e, now: t }) {
	let { Button: n, List: r, ListRow: i, Row: a, Section: o, Stack: s, Text: c, TextInput: l } = Z, u = $.develop.useCanvasToolHeld(), [d, f] = X.useState(""), p = e.here.photoId;
	if (!p) return null;
	let m = Q.notesFor(p), h = m.findIndex((t) => t.id === e.selectedNote), g = e.noteDraft?.photoId === p ? e.noteDraft : null, _ = e.here.developPhotoId === p, v = !_ && e.here.selectedIds.length > 1, y = !!g && g.x < 0, b = () => {
		Q.startNote(p), $.develop.setCanvasTool(ms);
	}, x = () => {
		Q.cancelNote(), u && $.develop.setCanvasTool(null), f("");
	}, S = () => {
		Q.postNote(d), f("");
	};
	return /* @__PURE__ */ X.createElement(o, {
		title: "Notes",
		right: y ? /* @__PURE__ */ X.createElement(n, {
			size: "sm",
			variant: "ghost",
			title: "Click the photo where the note belongs",
			onClick: x
		}, "Cancel") : /* @__PURE__ */ X.createElement(n, {
			size: "sm",
			variant: "ghost",
			disabled: !_ || !!g,
			title: _ ? "Pin a note to a point of the photo" : v ? "Notes are for one photo at a time: open one in Develop to pin a note to it" : "Open the photo in Develop to pin a note to it",
			onClick: b
		}, "Add note")
	}, /* @__PURE__ */ X.createElement(s, { gap: 6 }, g && !y && /* @__PURE__ */ X.createElement(a, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(l, {
		value: d,
		autoFocus: !0,
		onChange: f,
		onKeyDown: (e) => {
			e.key === "Enter" && S(), e.key === "Escape" && x();
		},
		placeholder: "Note",
		"aria-label": "Note"
	})), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		disabled: !d.trim(),
		onClick: S
	}, "Post"), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		variant: "ghost",
		onClick: x
	}, "Cancel")), v && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "muted"
	}, "Select one photo to see its notes."), !v && m.length === 0 && !g && /* @__PURE__ */ X.createElement(c, {
		size: "xs",
		tone: "muted"
	}, "No notes on this photo."), !v && m.length > 0 && /* @__PURE__ */ X.createElement(r, {
		ariaLabel: "Notes",
		onBackgroundClick: () => h >= 0 && Q.selectNote(m[h].id)
	}, m.map((e, n) => /* @__PURE__ */ X.createElement(i, {
		key: e.id,
		label: `${n + 1}. ${e.text}`,
		detail: Zo(e, (e) => Q.nameOf(e), t).detail,
		title: Zo(e, (e) => Q.nameOf(e), t).title,
		selected: n === h,
		dimmed: e.done,
		onClick: () => Q.selectNote(e.id),
		actions: [{
			label: e.done ? `Reopen note ${n + 1}` : `Resolve note ${n + 1}`,
			icon: e.done ? "↺" : "✓",
			title: e.done ? "Reopen" : "Resolve",
			pressed: e.done,
			onClick: () => Q.resolveNote(p, e.id, !e.done)
		}],
		onRemove: () => void Z.confirmDialog({
			title: "Delete note",
			message: "Delete this note and its replies for everyone in the room?",
			confirmLabel: "Delete",
			variant: "danger"
		}).then((t) => t && Q.deleteNote(p, e.id)),
		removeLabel: `Delete note ${n + 1}`
	}))), !v && h >= 0 && /* @__PURE__ */ X.createElement(hs, {
		key: m[h].id,
		note: m[h],
		n: h + 1,
		photoId: p
	})));
}
//#endregion
//#region src/ui/CollabPanel.tsx
function _s() {
	return X.useSyncExternalStore(Q.subscribe, Q.getView);
}
function vs(e = 5e3) {
	let [t, n] = X.useState(Date.now());
	return X.useEffect(() => {
		let t = setInterval(() => n(Date.now()), e);
		return () => clearInterval(t);
	}, [e]), t;
}
function ys({ view: e }) {
	let { Field: t, Row: n, Select: r, TextInput: i } = Z, [a, o] = X.useState(e.profile.name);
	return X.useEffect(() => o(e.profile.name), [e.profile.name]), /* @__PURE__ */ X.createElement(n, {
		gap: 8,
		align: "flex-end"
	}, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(t, { label: "Your name" }, /* @__PURE__ */ X.createElement(i, {
		value: a,
		onChange: o,
		onBlur: () => Q.setProfile({
			...e.profile,
			name: a.trim()
		}),
		placeholder: "Shown to the team",
		"aria-label": "Your name"
	}))), /* @__PURE__ */ X.createElement("div", { style: { width: 110 } }, /* @__PURE__ */ X.createElement(t, { label: "Role" }, /* @__PURE__ */ X.createElement(r, {
		value: e.profile.role,
		onChange: (t) => Q.setProfile({
			...e.profile,
			role: y.find((e) => e === t) ?? ""
		}),
		options: [{
			value: "",
			label: "None"
		}, ...y.map((e) => ({
			value: e,
			label: Ho[e]
		}))],
		ariaLabel: "Your role"
	}))));
}
var bs = {
	display: "flex",
	flexDirection: "column",
	overflowWrap: "anywhere",
	minWidth: 0
};
function xs({ view: e, now: t }) {
	let { Badge: n, Button: r, Card: i, Section: a, Stack: o, Text: s } = Z, c = e.room, l = e.engine;
	if (!c) return null;
	let u = c.transport === "folder" ? `Shared folder: ${c.folderLabel || "chosen folder"}` : e.relayMode === "socket" ? "Relay, live connection." : "Relay, checked every few seconds.", d = e.phase === "running" ? l?.phase === "live" ? "Connected" : l?.phase === "offline" ? "Offline" : l?.phase === "problem" ? "Problem" : "Connecting" : e.phase === "starting" ? "Starting" : e.phase === "problem" ? "Problem" : "Paused", f = e.phase === "problem" ? e.problem : l?.phase === "live" ? "" : l?.detail ?? "";
	return /* @__PURE__ */ X.createElement(i, null, /* @__PURE__ */ X.createElement(a, {
		title: "Room",
		right: /* @__PURE__ */ X.createElement(n, null, d)
	}, /* @__PURE__ */ X.createElement(o, { gap: 6 }, /* @__PURE__ */ X.createElement("div", { style: bs }, /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "secondary",
		title: c.transport === "folder" ? "It keeps the record; through it, changes take seconds to minutes." : void 0
	}, u)), f && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "danger"
	}, f), l && l.members.length > 0 && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "secondary"
	}, "Connected directly to ", l.members.filter((e) => e.link === "direct").length, " of ", l.members.length, " ", l.members.length === 1 ? "teammate" : "teammates"), e.phase === "other-project" && /* @__PURE__ */ X.createElement(o, { gap: 6 }, /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "secondary"
	}, "This room follows ", c.project || "another project", ". Open it to sync, or let the room follow the project open now."), /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		onClick: () => void Q.useOpenProject()
	}, "Use this project")), e.phase === "no-project" && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "secondary"
	}, "Open the shoot's folder to sync."), l && l.unsent > 0 && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "secondary"
	}, l.unsent, " ", l.unsent === 1 ? "change" : "changes", " waiting to be sent"), l && l.rejected > 0 && /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "warning"
	}, l.rejected, " ", l.rejected === 1 ? "entry" : "entries", " turned away: not sealed with this room's code"), l?.held.map((e) => /* @__PURE__ */ X.createElement(s, {
		key: e.by,
		size: "xs",
		tone: "warning"
	}, e.name, "'s clock runs ", qo(e.aheadMs), " ahead; their changes wait until it is set right.")), c.transport === "relay" && e.phase === "running" && e.relayMode === "poll" && e.socketAccess !== "unavailable" && /* @__PURE__ */ X.createElement(ws, {
		relayUrl: c.relayUrl,
		access: e.socketAccess
	}), /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "muted"
	}, "Last change from the team: ", Ko(Cs(e), t)), e.roomId && /* @__PURE__ */ X.createElement("div", { style: bs }, /* @__PURE__ */ X.createElement(s, {
		size: "xs",
		tone: "muted",
		mono: !0,
		selectable: !0
	}, "Room id ", Ss(e.roomId)[0], /* @__PURE__ */ X.createElement("wbr", null), Ss(e.roomId)[1])))));
}
function Ss(e) {
	let t = Math.ceil(e.length / 2);
	return [e.slice(0, t), e.slice(t)];
}
function Cs(e) {
	let t = (e.engine?.members ?? []).map((e) => e.lastChangeAt).filter((e) => e !== null);
	return t.length ? Math.max(...t) : null;
}
function ws({ relayUrl: e, access: t }) {
	let { Button: n, Text: r } = Z;
	return t === "after-restart" ? /* @__PURE__ */ X.createElement(r, {
		size: "xs",
		tone: "secondary"
	}, "Restart Safelight to switch to the live connection.") : /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		onClick: () => void Q.allowLiveConnection(e)
	}, "Use a live connection");
}
function Ts({ text: e }) {
	let { Text: t } = Z;
	return /* @__PURE__ */ X.createElement(t, {
		size: "xs",
		tone: "secondary",
		truncate: !0,
		title: e
	}, e);
}
function Es({ view: e, now: t }) {
	let { Section: n, Stack: r, Row: i, Text: a, tokens: o } = Z, s = e.engine?.members ?? [];
	return /* @__PURE__ */ X.createElement(n, { title: "People" }, s.length === 0 ? /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, "Nobody else has been heard from yet.") : /* @__PURE__ */ X.createElement(r, { gap: 4 }, s.map((e) => /* @__PURE__ */ X.createElement(i, {
		key: e.id,
		gap: 6,
		align: "baseline"
	}, /* @__PURE__ */ X.createElement("span", { style: {
		width: 6,
		height: 6,
		borderRadius: 3,
		flex: "none",
		background: e.fresh ? o.labelGreen : o.textMuted
	} }), /* @__PURE__ */ X.createElement(a, null, e.name), e.role && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, Ho[e.role]), /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(Ts, { text: e.fresh ? e.photo ? `${Qo(e.module, e.editing, e.role)} ${Q.photoNameFor(e.photo)}` : Qo(e.module, !1, e.role) : `seen ${Ko(e.seenAt, t)}` })), /* @__PURE__ */ X.createElement("span", { style: { flex: "none" } }, /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: e.link === "direct" ? "success" : "muted",
		title: Yo(e)
	}, Jo(e)))))));
}
function Ds({ view: e, ids: t }) {
	let { Button: n, Row: r, Select: i } = Z, [a, o] = X.useState(""), [s, c] = X.useState("editing"), l = e.team.some((e) => e.id === a) ? a : "";
	return /* @__PURE__ */ X.createElement(r, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ X.createElement(i, {
		value: l,
		onChange: o,
		options: [{
			value: "",
			label: "Nobody"
		}, ...e.team.map((e) => ({
			value: e.id,
			label: e.name
		}))],
		ariaLabel: "Send to"
	})), /* @__PURE__ */ X.createElement("div", { style: { width: 92 } }, /* @__PURE__ */ X.createElement(i, {
		value: s,
		onChange: (e) => wt(e) && c(e),
		options: St.map((e) => ({
			value: e,
			label: Go[e]
		})),
		ariaLabel: "For"
	})), /* @__PURE__ */ X.createElement(n, {
		size: "sm",
		disabled: t.length === 0,
		title: l ? "Assign the selected photos and set their stage to match" : "Take the selected photos off everyone's list",
		onClick: () => Q.assign(t, l, l ? s : null)
	}, "Send"));
}
function Os({ view: e }) {
	let { Button: t, Section: n, SegmentedControl: r, Stack: i, Text: a } = Z, o = e.here.selectedIds.length ? e.here.selectedIds : e.here.photoId ? [e.here.photoId] : [], s = e.here.photoId, c = s ? Q.photoInfo(s) : null;
	return !s || !c ? null : /* @__PURE__ */ X.createElement(n, { title: o.length > 1 ? `${o.length} photos` : "This photo" }, /* @__PURE__ */ X.createElement(i, { gap: 6 }, /* @__PURE__ */ X.createElement(r, {
		size: "sm",
		value: c.stage,
		onChange: (e) => {
			let t = Ve(e) ? e : void 0;
			t && Q.setStage(o, t);
		},
		options: Fe.map((e) => ({
			value: e,
			label: Uo[e]
		}))
	}), c.assignee && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, "Assigned to ", c.assigneeName), /* @__PURE__ */ X.createElement(Ds, {
		view: e,
		ids: o
	}), c.editedBy.length > 0 && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "warning"
	}, "Being edited by ", c.editedBy.join(", ")), c.viewedBy.length > 0 && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, "Also open for ", c.viewedBy.join(", ")), c.waitingEdit && /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "secondary"
	}, c.waitingEditBy, " changed this photo's edit."), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		title: "Otherwise it is applied when you leave the photo",
		onClick: () => void Q.applyWaitingEdit(s)
	}, "Apply their edit")), c.tooBig && /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, "Part of this edit is too big to share (over 200 KB) and stays here.")));
}
function ks({ view: e }) {
	let { Button: t, Row: n, Section: r, Stack: i, Text: a, TextInput: o } = Z, [s, c] = X.useState(""), [l, u] = X.useState(null), d = e.here.selectedIds.length ? e.here.selectedIds : e.here.photoId ? [e.here.photoId] : [], f = e.here.photoId ? Q.photoInfo(e.here.photoId) : null, p = () => {
		Q.createCollection(s) && c("");
	};
	return /* @__PURE__ */ X.createElement(r, { title: "Team collections" }, /* @__PURE__ */ X.createElement(i, { gap: 4 }, e.collections.map((r) => {
		let i = e.filter.collection === r.id, s = f?.collections.includes(r.id) ?? !1;
		return l?.id === r.id ? /* @__PURE__ */ X.createElement(o, {
			key: r.id,
			value: l.name,
			autoFocus: !0,
			onChange: (e) => u({
				id: r.id,
				name: e
			}),
			onBlur: () => {
				Q.renameCollection(r.id, l.name), u(null);
			},
			onKeyDown: (e) => {
				e.key === "Enter" && e.currentTarget.blur(), e.key === "Escape" && u(null);
			},
			"aria-label": "Collection name"
		}) : /* @__PURE__ */ X.createElement(n, {
			key: r.id,
			gap: 4
		}, /* @__PURE__ */ X.createElement("div", {
			onDoubleClick: () => u({
				id: r.id,
				name: r.name
			}),
			title: "Double-click to rename",
			style: {
				flex: 1,
				minWidth: 0
			}
		}, /* @__PURE__ */ X.createElement(a, { truncate: !0 }, r.name, " ", /* @__PURE__ */ X.createElement(a, { tone: "muted" }, r.count))), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			active: i,
			title: "Show only this collection in the grid",
			onClick: () => Q.setFilter({
				...e.filter,
				collection: i ? "" : r.id
			})
		}, "Show"), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			disabled: d.length === 0,
			title: s ? "Take the selected photos out" : "Add the selected photos",
			onClick: () => Q.setInCollection(d, r.id, !s)
		}, s ? "Remove" : "Add"), /* @__PURE__ */ X.createElement(t, {
			size: "sm",
			variant: "ghost",
			title: "Delete this collection for everyone",
			onClick: () => void Z.confirmDialog({
				title: "Delete team collection",
				message: `Delete “${r.name}” for everyone in the room? The photos stay where they are.`,
				confirmLabel: "Delete",
				variant: "danger"
			}).then((e) => e && Q.deleteCollection(r.id))
		}, "✕"));
	}), /* @__PURE__ */ X.createElement(n, { gap: 4 }, /* @__PURE__ */ X.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ X.createElement(o, {
		value: s,
		onChange: c,
		onKeyDown: (e) => {
			e.key === "Enter" && p();
		},
		placeholder: "New collection",
		"aria-label": "New collection name"
	})), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: !s.trim(),
		onClick: p
	}, "New"))));
}
function As({ view: e }) {
	let { Section: t, Select: n, Stack: r, Toggle: i } = Z;
	return /* @__PURE__ */ X.createElement(t, { title: "Grid" }, /* @__PURE__ */ X.createElement(r, { gap: 6 }, /* @__PURE__ */ X.createElement(n, {
		value: e.filter.stage,
		onChange: (t) => Q.setFilter({
			...e.filter,
			stage: Ve(t) ? t : ""
		}),
		options: [{
			value: "",
			label: "Every stage"
		}, ...Fe.map((e) => ({
			value: e,
			label: `Only ${Uo[e].toLowerCase()}`
		}))],
		ariaLabel: "Show photos at stage"
	}), /* @__PURE__ */ X.createElement(i, {
		checked: e.filter.assignedToMe,
		onChange: (t) => Q.setFilter({
			...e.filter,
			assignedToMe: t
		}),
		label: "Assigned to me"
	}), /* @__PURE__ */ X.createElement(i, {
		checked: e.filter.hideOthersEditing,
		onChange: (t) => Q.setFilter({
			...e.filter,
			hideOthersEditing: t
		}),
		label: "Hide photos others are editing"
	})));
}
function js({ view: e }) {
	let { Button: t, Field: n, Section: r, Stack: i, Text: a, TextInput: o, Toggle: s } = Z, c = e.realtime.turn, [l, u] = X.useState(c?.url ?? ""), [d, f] = X.useState(c?.username ?? ""), [p, m] = X.useState(c?.credential ?? ""), h = e.engine?.compaction ? /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "warning",
		selectable: !0
	}, "The room's record isn't being kept small: ", e.engine.compaction) : null;
	if (!e.directAvailable) return /* @__PURE__ */ X.createElement(r, { title: "Connections" }, /* @__PURE__ */ X.createElement(i, { gap: 8 }, /* @__PURE__ */ X.createElement(a, {
		size: "xs",
		tone: "muted"
	}, "Direct connections aren't available in this window."), h));
	let g = Me(l), _ = l !== (c?.url ?? "") || d !== (c?.username ?? "") || p !== (c?.credential ?? "");
	return /* @__PURE__ */ X.createElement(r, { title: "Connections" }, /* @__PURE__ */ X.createElement(i, { gap: 8 }, h, /* @__PURE__ */ X.createElement(s, {
		checked: e.realtime.publicSignalling,
		onChange: (t) => Q.setRealtime({
			...e.realtime,
			publicSignalling: t
		}),
		label: /* @__PURE__ */ X.createElement("span", { title: `Teammates connect directly, so changes arrive at once. To find each other they leave sealed notes on public Nostr relays and WebTorrent trackers, which see your IP address and a room tag that changes daily, never your photos or edits. Off, they find each other through ${e.room?.transport === "relay" ? "your relay" : "the shared folder, which is slower"}.` }, "Find teammates over the internet"),
		ariaLabel: "Find teammates over the internet"
	}), /* @__PURE__ */ X.createElement(n, { label: "TURN server (optional)" }, /* @__PURE__ */ X.createElement(i, { gap: 4 }, /* @__PURE__ */ X.createElement(o, {
		value: l,
		onChange: u,
		placeholder: "turns:turn.your-studio.com:5349",
		"aria-label": "TURN server",
		title: "For networks that block direct connections, if your studio runs one: turn: or turns: address."
	}), /* @__PURE__ */ X.createElement(o, {
		value: d,
		onChange: f,
		placeholder: "User name",
		"aria-label": "TURN user name"
	}), /* @__PURE__ */ X.createElement(o, {
		value: p,
		onChange: m,
		type: "password",
		placeholder: "Password",
		"aria-label": "TURN password"
	}), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		disabled: !_ || l !== "" && !g,
		onClick: () => Q.setRealtime({
			...e.realtime,
			turn: g ? {
				url: g,
				username: d,
				credential: p
			} : null
		})
	}, "Save")))));
}
function Ms({ autoStage: e }) {
	let { Button: t, Row: n, Stack: r, Toggle: i } = Z, [a, o] = X.useState(!1);
	return /* @__PURE__ */ X.createElement(r, { gap: 8 }, /* @__PURE__ */ X.createElement(i, {
		checked: e,
		onChange: (e) => Q.setAutoStage(e),
		label: "Advance stages automatically"
	}), /* @__PURE__ */ X.createElement(n, { gap: 6 }, /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		onClick: () => void Q.copyCode().then(() => {
			o(!0), setTimeout(() => o(!1), 2e3);
		})
	}, a ? "Copied" : "Copy room code"), /* @__PURE__ */ X.createElement(t, {
		size: "sm",
		variant: "danger",
		onClick: () => void Z.confirmDialog({
			title: "Leave room",
			message: "Stop syncing with this room on this computer? Your catalogue keeps everything it has. You can join again with the room code.",
			confirmLabel: "Leave"
		}).then((e) => e ? Q.leaveRoom() : void 0)
	}, "Leave room")));
}
function Ns() {
	let { Stack: e, Text: t } = Z, n = _s(), r = vs();
	return n.mainWindow ? /* @__PURE__ */ X.createElement("div", { style: { padding: 12 } }, /* @__PURE__ */ X.createElement(e, { gap: 14 }, /* @__PURE__ */ X.createElement(ys, { view: n }), n.room ? /* @__PURE__ */ X.createElement(X.Fragment, null, /* @__PURE__ */ X.createElement(xs, {
		view: n,
		now: r
	}), n.phase === "running" && /* @__PURE__ */ X.createElement(X.Fragment, null, /* @__PURE__ */ X.createElement(Es, {
		view: n,
		now: r
	}), /* @__PURE__ */ X.createElement(Os, { view: n }), /* @__PURE__ */ X.createElement(gs, {
		view: n,
		now: r
	}), /* @__PURE__ */ X.createElement(ss, { now: r }), /* @__PURE__ */ X.createElement(ks, { view: n }), /* @__PURE__ */ X.createElement(ls, { view: n }), /* @__PURE__ */ X.createElement(As, { view: n }), /* @__PURE__ */ X.createElement(js, { view: n })), /* @__PURE__ */ X.createElement(Ms, { autoStage: Q.autoStage() })) : /* @__PURE__ */ X.createElement(is, null))) : /* @__PURE__ */ X.createElement("div", { style: { padding: 12 } }, /* @__PURE__ */ X.createElement(t, {
		size: "xs",
		tone: "secondary"
	}, "Studio Collab runs in the main window. What you change here reaches the room through it."));
}
//#endregion
//#region src/ui/PresenceBar.tsx
function Ps() {
	let { Text: e, tokens: t } = Z, n = _s(), r = (n.engine?.members ?? []).filter((e) => e.fresh);
	return n.phase !== "running" || r.length === 0 ? null : /* @__PURE__ */ X.createElement("div", { style: {
		display: "flex",
		gap: 14,
		padding: "3px 10px",
		borderBottom: `1px solid ${t.borderSubtle}`,
		overflow: "hidden",
		whiteSpace: "nowrap"
	} }, r.map((n) => /* @__PURE__ */ X.createElement("span", {
		key: n.id,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 5
		}
	}, /* @__PURE__ */ X.createElement("span", { style: {
		width: 6,
		height: 6,
		borderRadius: 3,
		background: n.editing ? t.labelYellow : t.labelGreen
	} }), /* @__PURE__ */ X.createElement(e, null, n.name), n.photo && /* @__PURE__ */ X.createElement(e, { tone: "secondary" }, Qo(n.module, n.editing, n.role), " ", Q.photoNameFor(n.photo)))));
}
//#endregion
//#region src/index.tsx
var Fs = `${O}.panel`, Is = null;
function Ls(e) {
	let t = /* @__PURE__ */ new Set(), n = new To(Bo(e, t));
	Is = n, Vo(e.react, e.ui, n, e), e.registerPanel({
		id: Fs,
		title: "Studio Collab",
		component: Ns,
		defaultDock: {
			module: "library",
			direction: "right"
		}
	}), e.registerSlot({
		id: `${O}.presence`,
		slot: "library-subbar",
		component: Ps
	}), e.registerSlot({
		id: `${O}.notes`,
		slot: "develop-canvas-overlay",
		component: fs
	}), e.registerThumbnailBadge({
		id: `${O}.stage`,
		component: ns,
		order: 60
	}), e.registerThumbnailBadge({
		id: `${O}.assignee`,
		component: rs,
		order: 50
	}), e.registerSettings({
		title: "Studio Collab",
		fields: ve
	}), e.registerCatalogHooks({
		id: `${O}.edits`,
		onEditCommit: async ({ photo: e }) => {
			for (let n of t) n(e.id);
		}
	}), e.registerExportProcessor({
		id: `${O}.exported`,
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
function Rs() {
	Is?.dispose(), Is = null;
}
//#endregion
export { Fs as PANEL_ID, Ls as activate, Rs as deactivate };

//# sourceMappingURL=index.js.map