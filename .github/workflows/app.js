import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://ffzshzdzbcccynfxzoqg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_9ZhvqeW_oDLH2_-vt3qBCQ_8vyOo_i8";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);
const state = {
  session: null,
  myProfile: null,
  profiles: [],
  viewedHandle: new URLSearchParams(location.search).get("u") || "",
  viewedProfile: null,
  activeTab: "profile",
  dmPeerId: ""
};

function setBanner(text) { $("statusBanner").textContent = text || ""; }

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function applySkin(profile) {
  const skinKey = profile?.skin_key || "scene";
  const names = profile?.skin_names || {
    scene: "SpaceEight Neon",
    bebo: "Chalkboard '07",
    aero: "Aero 26"
  };
  document.documentElement.setAttribute("data-theme", skinKey);
  $("skinSwitcher").innerHTML = ["scene", "bebo", "aero"].map((k) =>
    `<button type="button" class="${k === skinKey ? "" : "secondary"}" data-skin="${k}">${escapeHtml(names[k] || k)}</button>`
  ).join("");
  $("skinSwitcher").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.documentElement.setAttribute("data-theme", btn.dataset.skin);
      if (state.session && state.viewedProfile?.id === state.session.user.id) {
        await supabase.from("profiles").update({ skin_key: btn.dataset.skin }).eq("id", state.session.user.id);
        await refreshAll();
      }
    });
  });

  if (profile?.logo_url && /^https:\/\//i.test(profile.logo_url)) {
    $("brandLogo").src = profile.logo_url;
    $("brandLogo").classList.remove("hidden");
  } else {
    $("brandLogo").classList.add("hidden");
  }
}

function setTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll("section[id^='tab-']").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== `tab-${tab}`);
  });
  $("tabs").querySelectorAll("button").forEach((btn) => {
    btn.classList.toggle("secondary", btn.dataset.tab !== tab);
  });
}

$("tabs").addEventListener("click", (e) => {
  const tab = e.target.closest("button")?.dataset.tab;
  if (tab) setTab(tab);
});

async function uploadToBucket(file, folder) {
  const uid = state.session.user.id;
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${uid}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("spaceeight-media").upload(path, file, { upsert: false });
  if (error) throw error;
  return supabase.storage.from("spaceeight-media").getPublicUrl(path).data.publicUrl;
}

async function refreshAll() {
  const { data: { session } } = await supabase.auth.getSession();
  state.session = session;

  const { data: profiles } = await supabase.from("profiles").select("*").order("created_at", { ascending: true });
  state.profiles = profiles || [];
  state.myProfile = session ? state.profiles.find((p) => p.id === session.user.id) || null : null;

  $("authStatus").textContent = state.myProfile ? `Signed in as @${state.myProfile.handle}` : session ? "Signed in (finish handle)" : "Signed out";
  $("signOutBtn").classList.toggle("hidden", !session);

  $("profilePicker").innerHTML = state.profiles.map((p) =>
    `<option value="${escapeHtml(p.handle)}">@${escapeHtml(p.handle)}</option>`
  ).join("");

  const target = state.profiles.find((p) => p.handle === state.viewedHandle) || state.myProfile || state.profiles[0] || null;
  state.viewedProfile = target;
  if (target) {
    state.viewedHandle = target.handle;
    $("profilePicker").value = target.handle;
    const url = new URL(location.href);
    url.searchParams.set("u", target.handle);
    history.replaceState(null, "", url);
  }

  applySkin(target);
  renderProfile();
  renderDirectory();
  renderBulletins();
  renderMessages();
}

function renderProfile() {
  const p = state.viewedProfile;
  if (!p) {
    $("profileTitle").textContent = "No profiles yet";
    return;
  }
  $("profileTitle").textContent = `${p.display_name || p.handle} (@${p.handle})`;
  $("marqueeBar").textContent = p.marquee || "★ SPACEEIGHT 2026 ★";
  $("avatarImg").src = p.avatar_url || "";
  $("moodText").textContent = p.mood;
  $("statusText").textContent = p.status;
  $("bioText").textContent = p.bio;

  const interests = p.interests || {};
  $("interestsBox").innerHTML = `
    <div><strong>General:</strong> ${escapeHtml(interests.general || "")}</div>
    <div><strong>Music:</strong> ${escapeHtml(interests.music || "")}</div>
    <div><strong>Movies:</strong> ${escapeHtml(interests.movies || "")}</div>
  `;

  const isMe = state.session && state.session.user.id === p.id;
  $("friendBtn").classList.toggle("hidden", !state.session || isMe);
  $("dmShortcutBtn").classList.toggle("hidden", !state.session || isMe);
  $("commentForm").classList.toggle("hidden", !state.session || !p.allow_comments);

  if (isMe) {
    $("setDisplayName").value = p.display_name || "";
    $("setMood").value = p.mood || "";
    $("setStatus").value = p.status || "";
    $("setMarquee").value = p.marquee || "";
    $("setBio").value = p.bio || "";
    $("setInterestGeneral").value = interests.general || "";
    $("setInterestMusic").value = interests.music || "";
    $("setInterestMovies").value = interests.movies || "";
    $("setSkinScene").value = p.skin_names?.scene || "SpaceEight Neon";
    $("setSkinBebo").value = p.skin_names?.bebo || "Chalkboard '07";
    $("setSkinAero").value = p.skin_names?.aero || "Aero 26";
    $("setLogoUrl").value = p.logo_url || "";
    $("setAllowComments").checked = Boolean(p.allow_comments);
  }

  loadTop8AndFriendState(p);
  loadComments(p.id);
  loadMedia(p.id);
}

async function loadTop8AndFriendState(profile) {
  const { data: rows } = await supabase.from("friendships").select("*").eq("user_id", profile.id);
  const byId = new Map(state.profiles.map((x) => [x.id, x]));
  const slots = Array.from({ length: 8 }, (_, idx) => {
    const row = (rows || []).find((r) => r.top8_slot === idx + 1);
    const friend = row ? byId.get(row.friend_id) : null;
    return `
      <div class="slot" data-handle="${escapeHtml(friend?.handle || "")}">
        <div>#${idx + 1}</div>
        ${friend?.avatar_url ? `<img src="${escapeHtml(friend.avatar_url)}" alt="" />` : ""}
        <div>${friend ? `@${escapeHtml(friend.handle)}` : "Open Slot"}</div>
      </div>
    `;
  });
  $("top8Grid").innerHTML = slots.join("");
  $("top8Grid").querySelectorAll(".slot").forEach((el) => {
    el.addEventListener("click", () => {
      if (!el.dataset.handle) return;
      state.viewedHandle = el.dataset.handle;
      refreshAll();
    });
  });

  if (state.session && state.session.user.id !== profile.id) {
    const { data: existing } = await supabase
      .from("friendships")
      .select("friend_id")
      .eq("user_id", state.session.user.id)
      .eq("friend_id", profile.id)
      .maybeSingle();
    $("friendBtn").textContent = existing ? "✕ Remove Friend" : "+ Add Friend";
  }
}

async function loadComments(profileId) {
  const { data } = await supabase
    .from("guestbook_comments")
    .select("*")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false });
  const byId = new Map(state.profiles.map((x) => [x.id, x]));
  $("commentsList").innerHTML = (data || []).map((c) => {
    const author = byId.get(c.author_id);
    const canDelete = state.session && (state.session.user.id === c.author_id || state.session.user.id === c.profile_id);
    return `
      <div class="item">
        <div><strong>@${escapeHtml(author?.handle || "user")}</strong> · <button type="button" class="secondary" data-like="${c.id}">♥ ${c.likes}</button> ${canDelete ? `<button type="button" class="secondary" data-del-comment="${c.id}">Delete</button>` : ""}</div>
        <div>${escapeHtml(c.body)}</div>
      </div>
    `;
  }).join("") || "<p>No comments yet.</p>";

  $("commentsList").querySelectorAll("[data-like]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await supabase.rpc("increment_comment_like", { comment_id: btn.dataset.like });
      loadComments(profileId);
    });
  });
  $("commentsList").querySelectorAll("[data-del-comment]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await supabase.from("guestbook_comments").delete().eq("id", btn.dataset.delComment);
      loadComments(profileId);
    });
  });
}

async function loadMedia(ownerId) {
  const { data } = await supabase.from("media_items").select("*").eq("owner_id", ownerId).order("created_at", { ascending: false });
  const song = (data || []).find((m) => m.is_profile_song) || (data || []).find((m) => m.kind === "audio");
  if (song) {
    $("profileAudio").src = song.storage_path;
    $("profileAudio").classList.remove("hidden");
  } else {
    $("profileAudio").classList.add("hidden");
  }
  $("mediaList").innerHTML = (data || []).map((m) => `
    <div class="item">
      <div><strong>${escapeHtml(m.title)}</strong> (${m.kind})</div>
      ${m.kind === "video"
        ? `<video src="${escapeHtml(m.storage_path)}" controls style="max-width:100%;"></video>`
        : `<audio src="${escapeHtml(m.storage_path)}" controls style="width:100%;"></audio>`}
    </div>
  `).join("") || "<p>No uploads yet.</p>";
}

function renderDirectory() {
  $("directoryList").innerHTML = state.profiles.map((p) => `
    <div class="item row" style="justify-content:space-between;">
      <div><strong>@${escapeHtml(p.handle)}</strong> — ${escapeHtml(p.status || "")}</div>
      <button type="button" class="secondary" data-view="${escapeHtml(p.handle)}">View Profile</button>
    </div>
  `).join("");
  $("directoryList").querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.viewedHandle = btn.dataset.view;
      setTab("profile");
      refreshAll();
    });
  });
}

async function renderBulletins() {
  const { data } = await supabase.from("bulletins").select("*").order("created_at", { ascending: false }).limit(50);
  const byId = new Map(state.profiles.map((x) => [x.id, x]));
  $("bulletinsList").innerHTML = (data || []).map((b) => `
    <div class="item">
      <div><strong>${escapeHtml(b.title)}</strong> by @${escapeHtml(byId.get(b.author_id)?.handle || "user")}</div>
      <div>${escapeHtml(b.body)}</div>
    </div>
  `).join("") || "<p>No bulletins yet.</p>";
}

async function renderMessages() {
  if (!state.session) {
    $("dmThread").innerHTML = "<p>Sign in to use Direct Messages.</p>";
    return;
  }
  const others = state.profiles.filter((p) => p.id !== state.session.user.id);
  $("dmRecipient").innerHTML = others.map((p) => `<option value="${p.id}">@${escapeHtml(p.handle)}</option>`).join("");
  if (!state.dmPeerId && others[0]) state.dmPeerId = others[0].id;
  if (state.dmPeerId) $("dmRecipient").value = state.dmPeerId;
  if (!state.dmPeerId) return;

  const uid = state.session.user.id;
  const { data } = await supabase
    .from("direct_messages")
    .select("*")
    .or(`and(sender_id.eq.${uid},recipient_id.eq.${state.dmPeerId}),and(sender_id.eq.${state.dmPeerId},recipient_id.eq.${uid})`)
    .order("created_at", { ascending: true });

  $("dmThread").innerHTML = (data || []).map((m) => `
    <div class="item"><strong>${m.sender_id === uid ? "You" : "Them"}:</strong> ${escapeHtml(m.body)}</div>
  `).join("") || "<p>No messages yet.</p>";
}

$("signUpBtn").addEventListener("click", async () => {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  const handle = $("authHandle").value.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return setBanner(error.message);
  if (data.user) {
    const { error: pErr } = await supabase.from("profiles").insert({ id: data.user.id, handle, display_name: handle });
    if (pErr) return setBanner(pErr.message);
  }
  setBanner("Account created. Check email confirmation if enabled.");
  refreshAll();
});

$("signInBtn").addEventListener("click", async () => {
  const { error } = await supabase.auth.signInWithPassword({
    email: $("authEmail").value.trim(),
    password: $("authPassword").value
  });
  if (error) return setBanner(error.message);
  setBanner("Signed in.");
  refreshAll();
});

$("signOutBtn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  refreshAll();
});

$("profilePicker").addEventListener("change", (e) => {
  state.viewedHandle = e.target.value;
  refreshAll();
});

$("friendBtn").addEventListener("click", async () => {
  const uid = state.session.user.id;
  const fid = state.viewedProfile.id;
  const { data: existing } = await supabase.from("friendships").select("friend_id").eq("user_id", uid).eq("friend_id", fid).maybeSingle();
  if (existing) {
    await supabase.from("friendships").delete().eq("user_id", uid).eq("friend_id", fid);
  } else {
    const { data: mine } = await supabase.from("friendships").select("top8_slot").eq("user_id", uid);
    const used = new Set((mine || []).map((r) => r.top8_slot));
    const slot = [1, 2, 3, 4, 5, 6, 7, 8].find((n) => !used.has(n)) || null;
    await supabase.from("friendships").insert({ user_id: uid, friend_id: fid, top8_slot: slot });
  }
  refreshAll();
});

$("dmShortcutBtn").addEventListener("click", () => {
  state.dmPeerId = state.viewedProfile.id;
  setTab("messages");
  renderMessages();
});

$("dmRecipient").addEventListener("change", (e) => {
  state.dmPeerId = e.target.value;
  renderMessages();
});

$("dmForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session || !state.dmPeerId) return;
  const body = $("dmBody").value.trim();
  if (!body) return;
  const { error } = await supabase.from("direct_messages").insert({
    sender_id: state.session.user.id,
    recipient_id: state.dmPeerId,
    body
  });
  if (error) return setBanner(error.message);
  $("dmBody").value = "";
  renderMessages();
});

$("commentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session || !state.viewedProfile) return;
  const body = $("commentBody").value.trim();
  if (!body) return;
  const { error } = await supabase.from("guestbook_comments").insert({
    profile_id: state.viewedProfile.id,
    author_id: state.session.user.id,
    body
  });
  if (error) return setBanner(error.message);
  $("commentBody").value = "";
  loadComments(state.viewedProfile.id);
});

$("bulletinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session) return setBanner("Sign in first.");
  const title = $("bulletinTitle").value.trim();
  const body = $("bulletinBody").value.trim();
  if (!title || !body) return;
  const { error } = await supabase.from("bulletins").insert({ author_id: state.session.user.id, title, body });
  if (error) return setBanner(error.message);
  e.target.reset();
  renderBulletins();
});

$("mediaForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session) return setBanner("Sign in first.");
  const file = $("mediaFile").files?.[0];
  if (!file) return;
  try {
    const url = await uploadToBucket(file, $("mediaKind").value);
    const { error } = await supabase.from("media_items").insert({
      owner_id: state.session.user.id,
      kind: $("mediaKind").value,
      title: file.name,
      storage_path: url,
      is_profile_song: $("mediaKind").value === "audio"
    });
    if (error) throw error;
    $("mediaFile").value = "";
    loadMedia(state.session.user.id);
  } catch (err) {
    setBanner(err.message);
  }
});

$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.session) return setBanner("Sign in first.");
  let avatar_url = state.myProfile?.avatar_url || "";
  const file = $("setAvatarFile").files?.[0];
  if (file) avatar_url = await uploadToBucket(file, "avatars");

  const { error } = await supabase.from("profiles").update({
    display_name: $("setDisplayName").value.trim(),
    mood: $("setMood").value.trim(),
    status: $("setStatus").value.trim(),
    marquee: $("setMarquee").value.trim(),
    bio: $("setBio").value.trim(),
    interests: {
      general: $("setInterestGeneral").value.trim(),
      music: $("setInterestMusic").value.trim(),
      movies: $("setInterestMovies").value.trim()
    },
    skin_names: {
      scene: $("setSkinScene").value.trim() || "SpaceEight Neon",
      bebo: $("setSkinBebo").value.trim() || "Chalkboard '07",
      aero: $("setSkinAero").value.trim() || "Aero 26"
    },
    logo_url: $("setLogoUrl").value.trim(),
    allow_comments: $("setAllowComments").checked,
    avatar_url
  }).eq("id", state.session.user.id);

  if (error) return setBanner(error.message);
  setBanner("Saved.");
  refreshAll();
});

$("copyLinkBtn").addEventListener("click", async () => {
  await navigator.clipboard?.writeText(location.href);
  setBanner("Profile link copied.");
});

supabase.auth.onAuthStateChange(() => refreshAll());
supabase.channel("spaceeight-live")
  .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, () => renderMessages())
  .on("postgres_changes", { event: "*", schema: "public", table: "guestbook_comments" }, () => {
    if (state.viewedProfile) loadComments(state.viewedProfile.id);
  })
  .subscribe();

refreshAll();
