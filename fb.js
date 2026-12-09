// Facebook Instant Games wrapper. Works as a no-op outside Facebook.
window.FBGame = {
  active: false,
  async init() {
    if (!window.FBInstant) return;
    try {
      await FBInstant.initializeAsync();
      FBInstant.setLoadingProgress(100);
      await FBInstant.startGameAsync();
      this.active = true;
    } catch (e) { console.warn('FBInstant init failed', e); }
  },
  playerName() { return this.active ? FBInstant.player.getName() : null; },
  playerId() { return this.active ? FBInstant.player.getID() : null; },
  playerPhoto() { return this.active ? FBInstant.player.getPhoto() : null; },
  // Room id = the Facebook context (thread/group) when playing with friends.
  contextId() { return this.active ? FBInstant.context.getID() : null; },
  async chooseFriend() {
    if (!this.active) return null;
    await FBInstant.context.chooseAsync();
    return FBInstant.context.getID();
  },
  async notifyTurn(text) {
    if (!this.active || !FBInstant.context.getID()) return;
    try {
      await FBInstant.updateAsync({ action: 'CUSTOM', cta: 'العب الآن', template: 'play_turn',
        image: SHARE_IMAGE, text: { default: text }, strategy: 'IMMEDIATE', notification: 'PUSH' });
    } catch (e) { console.warn('updateAsync failed', e); }
  },
  async share(text) {
    if (!this.active) return false;
    try { await FBInstant.shareAsync({ intent: 'INVITE', image: SHARE_IMAGE, text }); return true; } catch { return false; }
  }
};

// Small base64 image required by Facebook share/update APIs (generated from a canvas).
const SHARE_IMAGE = (() => {
  const c = document.createElement('canvas'); c.width = 600; c.height = 315;
  const g = c.getContext('2d');
  g.fillStyle = '#5e3a1a'; g.fillRect(0, 0, 600, 315);
  g.fillStyle = '#8b5a2b'; g.fillRect(20, 20, 560, 275);
  g.fillStyle = '#e9c46a'; g.font = 'bold 56px Tahoma'; g.textAlign = 'center';
  g.fillText('المنقلة السورية', 300, 175);
  return c.toDataURL('image/png');
})();
