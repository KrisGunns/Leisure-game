// ============================================================
// guestsave.js - signing out puts THIS device back to the save it had BEFORE it signed in.
// Loads after wipe.js (wraps functions from account.js, which stays untouched).
//  - Signing in / creating an account first stashes the save kept on the phone (the "guest" save).
//  - While signed in, the game works on the account's progress as before (autosave to cloud).
//  - Any sign-out (button, lost session, account deletion) restores the stash, so one account's progress is never
//    left on the phone to be linked to a second email. No stash (account made before this update) = old behaviour.
// ============================================================
const GUEST_SAVE_KEY = 'just_a_little_leisure_guest_save_v1';

function guestSaveStash() {
    try {
        localStorage.setItem(GUEST_SAVE_KEY, JSON.stringify({
            save: localStorage.getItem(SAVE_KEY),
            backup: localStorage.getItem(SAVE_BACKUP_KEY)
        }));
    } catch (e) { /* storage unavailable */ }
}
function guestSaveForget() { try { localStorage.removeItem(GUEST_SAVE_KEY); } catch (e) { /* ignore */ } }
function guestSaveRestore() {
    let g = null;
    try { g = JSON.parse(localStorage.getItem(GUEST_SAVE_KEY) || 'null'); } catch (e) { g = null; }
    if (!g) return false;   // nothing stashed: leave the local save alone
    saveDisabled = true;     // nothing may write the account's progress back before the reload
    try {
        if (g.save) localStorage.setItem(SAVE_KEY, g.save); else localStorage.removeItem(SAVE_KEY);
        if (g.backup) localStorage.setItem(SAVE_BACKUP_KEY, g.backup); else localStorage.removeItem(SAVE_BACKUP_KEY);
        localStorage.removeItem(GUEST_SAVE_KEY);
    } catch (e) { /* ignore */ }
    return true;
}

(function () {
    if (typeof accountSignOut !== 'function') return;

    // Stash before the first sign-in / sign-up; drop the stash again if the attempt fails.
    ['accountSignIn', 'accountSignUp'].forEach((name) => {
        const fn = window[name] || (typeof eval(name) === 'function' ? eval(name) : null);
        if (!fn) return;
        const wrapped = async function () {
            const wasSignedOut = !account;
            if (wasSignedOut) { try { saveGameProgress(); } catch (e) { /* ignore */ } guestSaveStash(); }
            try { return await fn.apply(this, arguments); }
            catch (e) { if (wasSignedOut && !account) guestSaveForget(); throw e; }
        };
        if (name === 'accountSignIn') accountSignIn = wrapped; else accountSignUp = wrapped;
    });

    // Every sign-out path funnels through accountSignOut(): restore the stash there.
    const origOut = accountSignOut;
    accountSignOut = function () {
        const was = !!account;
        origOut.apply(this, arguments);
        if (was) guestSaveRestore();
    };

    // Lost-session sign-out keeps the game running, so reload to pick up the restored save.
    if (typeof forceSignOut === 'function') {
        forceSignOut = function () {
            if (!account) return;
            accountSignOut();
            closeSettings();
            const reload = () => location.reload();
            try {
                showGameDialog({ message: 'You were signed out because this account was signed in on another device.\n\nThis device is back on the save it had before you signed in. You can sign in again from ⚙️ Settings.', okText: 'OK' }, reload);
            } catch (e) { /* dialog helper not ready */ }
            setTimeout(reload, 20000);
        };
    }
})();
