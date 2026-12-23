// Layered character for packs whose character.json has an "avatar" block: a canvas over the sprite
// draws the resting states and emotes live. The pack's pictures stay in use for the desk
// transition, while the figure loads, and where WebGL is missing. Drawing lives in avatar/.

const AVATAR_FADE_MS = 110;
// She notices the mouse within this many pet pictures around her face
const AVATAR_NOTICE_PICTURES = 3.5;
// Time for the graphics driver to come back after a reset
const AVATAR_RELOAD_MS = 3000;
const CHARACTER_AVATARS = {};

let avatarStage = null;
let avatarMode = '';
// The canvas stands in for the sprite now; false while the desk transition shows its frames
let avatarShown = false;
let avatarFade = null;
let avatarCursor = null;
let windowPosition = null;

async function loadAvatarText(path) {
  return window.__TAURI__.core.invoke('load_text_asset', { path });
}

async function loadAvatarImage(path) {
  const image = new Image();
  image.src = await window.__TAURI__.core.invoke('load_asset', { path });
  await image.decode();
  return createImageBitmap(image, { premultiplyAlpha: 'premultiply' });
}

/** Loads the selected pack's figure and swaps it in for the picture shown meanwhile. */
async function syncAvatar() {
  if (avatarMode === mode) return;
  dropAvatar();
  avatarMode = mode;
  const config = CHARACTER_AVATARS[mode];
  if (!config || !window.__TAURI__) return;
  const wanted = mode;
  let stage = null;
  try {
    const { AvatarStage } = await import('./avatar/AvatarStage.js');
    stage = await AvatarStage.create(config, loadAvatarText, loadAvatarImage);
  } catch (e) {
    console.error('avatar failed to load, staying with the pictures', e);
  }
  if (!stage) return;
  if (avatarMode !== wanted) {
    stage.dispose();
    return;
  }
  avatarStage = stage;
  stage.onLost = recoverAvatar;
  stage.canvas.style.opacity = '0';
  fadeLayer.before(stage.canvas);
  await watchCursor();
  if (sceneOwnsSprite() || emoteActive) return;
  spriteKey = '';
  renderCharacter(currentState, true);
}

function dropAvatar() {
  hideAvatar(0);
  avatarStage?.dispose();
  avatarStage = null;
  avatarMode = '';
}

/** The graphics context is gone: the pictures take over at once, then the figure is loaded anew. */
function recoverAvatar() {
  dropAvatar();
  spriteKey = '';
  if (!sceneOwnsSprite() && !emoteActive) renderCharacter(currentState, true);
  setTimeout(syncAvatar, AVATAR_RELOAD_MS);
}

function avatarDraws(state) {
  return Boolean(avatarStage?.figureFor(state));
}

function fadeAvatar(from, to, ms, done) {
  avatarFade?.cancel();
  avatarFade = avatarStage.canvas.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-out' });
  avatarStage.canvas.style.opacity = String(to);
  avatarFade.onfinish = done;
}

/** Draws the state live: a change of hands within one pose, a cross-fade otherwise. */
function showAvatar(state) {
  if (avatarShown && avatarStage.isInPose(state)) {
    avatarStage.enter(state);
    return;
  }
  if (avatarShown) {
    // Standing to seated without the desk scene: out and in again, like the pictures of other packs
    // This cuts off a first fade-in that is still running, which would have hidden the picture
    imgEl.style.visibility = 'hidden';
    fadeAvatar(1, 0, AVATAR_FADE_MS, () => {
      if (!avatarShown) return;
      avatarStage.begin(currentState);
      fadeAvatar(0, 1, AVATAR_FADE_MS, null);
    });
    return;
  }
  avatarShown = true;
  avatarStage.begin(state);
  avatarCursor?.start();
  // The picture below goes only when the canvas covers it, or the moving hair would uncover it
  fadeAvatar(0, 1, AVATAR_FADE_MS, () => { imgEl.style.visibility = 'hidden'; });
}

/** Hands over to the picture that is on the sprite. */
function hideAvatar(ms = AVATAR_FADE_MS) {
  if (!avatarShown) return;
  avatarShown = false;
  imgEl.style.visibility = '';
  avatarCursor?.stop();
  fadeAvatar(1, 0, ms, () => { if (!avatarShown) avatarStage?.stop(); });
}

/** False when the figure is not on screen or has no such emote, so that the caller shows it another way. */
function playAvatarEmote(name, ms) {
  return avatarShown && avatarStage.emote(name, ms / 1000);
}

async function watchCursor() {
  if (avatarCursor) return;
  const { CursorWatcher } = await import('./avatar/CursorWatcher.js');
  const win = window.__TAURI__.window.getCurrentWindow();
  windowPosition = await win.outerPosition();
  win.onMoved(({ payload }) => { windowPosition = payload; });
  avatarCursor = new CursorWatcher(async () => {
    const cursor = await window.__TAURI__.window.cursorPosition();
    const box = imgWrapper.getBoundingClientRect();
    const reach = box.height * AVATAR_NOTICE_PICTURES;
    return {
      x: ((cursor.x - windowPosition.x) / devicePixelRatio - box.left - box.width / 2) / reach,
      // The face is in the upper third of the picture
      y: ((cursor.y - windowPosition.y) / devicePixelRatio - box.top - box.height * 0.3) / reach,
    };
  }, (x, y) => avatarStage?.look(x, y));
}
