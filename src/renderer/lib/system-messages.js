export const RECENT_LIMIT = 5;
export const MORNING_END_HOUR = 12;

export const SYSTEM_MESSAGES = [
    { id: 'morning-coffee-first', category: 'morning', emoji: '☀️' },
    { id: 'morning-timer-patient', category: 'morning', emoji: '🌅' },
    { id: 'morning-tasks-snacks', category: 'morning', emoji: '🥐' },
    { id: 'morning-rooster', category: 'morning', emoji: '🐓' },
    { id: 'morning-early-bird', category: 'morning', emoji: '🐦' },
    { id: 'morning-rise-shine', category: 'morning', emoji: '🌞' },
    { id: 'morning-sunny-side-up', category: 'morning', emoji: '🍳' },
    { id: 'motivation-small-steps', category: 'motivation', emoji: '👣' },
    { id: 'motivation-got-this', category: 'motivation', emoji: '💪' },
    { id: 'motivation-next-25', category: 'motivation', emoji: '🎯' },
    { id: 'motivation-ship-it', category: 'motivation', emoji: '🚢' },
    { id: 'motivation-brick-by-brick', category: 'motivation', emoji: '🧱' },
    { id: 'motivation-summit', category: 'motivation', emoji: '🏔️' },
    { id: 'motivation-battery-low', category: 'motivation', emoji: '🔋' },
    { id: 'motivation-checkmarks', category: 'motivation', emoji: '✅' },
    { id: 'motivation-turtle', category: 'motivation', emoji: '🐢' },
    { id: 'fun-bugs-scared', category: 'fun', emoji: '🐛' },
    { id: 'fun-sloths', category: 'fun', emoji: '🦥' },
    { id: 'fun-idle-coffee', category: 'fun', emoji: '☕' },
    { id: 'fun-stretch', category: 'fun', emoji: '🧘' },
    { id: 'fun-rubber-duck', category: 'fun', emoji: '🦆' },
    { id: 'fun-cat-proud', category: 'fun', emoji: '🐱' },
    { id: 'fun-hydration', category: 'fun', emoji: '💧' },
    { id: 'fun-pizza', category: 'fun', emoji: '🍕' },
    { id: 'fun-socks', category: 'fun', emoji: '🧦' },
    { id: 'fun-trex', category: 'fun', emoji: '🦖' }
];

export function findSystemMessage(id) {
    return SYSTEM_MESSAGES.find((message) => message.id === id);
}

export function pickSystemMessage({ now = new Date(), recentIds = [], random = Math.random } = {}) {
    const eligible = SYSTEM_MESSAGES.filter(
        (message) => message.category !== 'morning' || now.getHours() < MORNING_END_HOUR
    );
    const fresh = eligible.filter((message) => !recentIds.includes(message.id));
    const pool = fresh.length > 0 ? fresh : eligible;

    return pool[Math.floor(random() * pool.length)];
}
