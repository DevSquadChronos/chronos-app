import { zonedParts } from '@/helpers/timezone';

export const RECENT_LIMIT = 5;
export const MORNING_END_HOUR = 12;

export const SYSTEM_MESSAGES = [
    {
        id: 'morning-coffee-first',
        category: 'morning',
        emoji: '☀️',
        text: 'Good morning. Coffee first, commits second.'
    },
    {
        id: 'morning-timer-patient',
        category: 'morning',
        emoji: '🌅',
        text: 'Morning. No rush, the timer is patient.'
    },
    {
        id: 'morning-tasks-snacks',
        category: 'morning',
        emoji: '🥐',
        text: "Good morning. Today's plan: tasks, snacks, repeat."
    },
    {
        id: 'morning-rooster',
        category: 'morning',
        emoji: '🐓',
        text: 'Good morning. The rooster already clocked in. Your turn.'
    },
    {
        id: 'morning-early-bird',
        category: 'morning',
        emoji: '🐦',
        text: 'Good morning. The early bird gets the first task done.'
    },
    {
        id: 'morning-rise-shine',
        category: 'morning',
        emoji: '🌞',
        text: "Rise and shine. The tasks won't track themselves."
    },
    {
        id: 'morning-sunny-side-up',
        category: 'morning',
        emoji: '🍳',
        text: 'Good morning. Hope your day turns out sunny side up.'
    },
    {
        id: 'motivation-small-steps',
        category: 'motivation',
        emoji: '👣',
        text: 'Small steps still count as progress. Keep going.'
    },
    {
        id: 'motivation-got-this',
        category: 'motivation',
        emoji: '💪',
        text: "You've got this. One task at a time."
    },
    {
        id: 'motivation-next-25',
        category: 'motivation',
        emoji: '🎯',
        text: 'Focus on the next 25 minutes. Future you says thanks.'
    },
    {
        id: 'motivation-ship-it',
        category: 'motivation',
        emoji: '🚢',
        text: 'Done is better than perfect. Ship it.'
    },
    {
        id: 'motivation-brick-by-brick',
        category: 'motivation',
        emoji: '🧱',
        text: "Brick by brick. That's how every great thing gets built."
    },
    {
        id: 'motivation-summit',
        category: 'motivation',
        emoji: '🏔️',
        text: "Every summit starts at the bottom. You're already climbing."
    },
    {
        id: 'motivation-battery-low',
        category: 'motivation',
        emoji: '🔋',
        text: 'Battery low? A short break is productive too.'
    },
    {
        id: 'motivation-checkmarks',
        category: 'motivation',
        emoji: '✅',
        text: 'Every checkmark is a tiny victory. Collect them all.'
    },
    {
        id: 'motivation-turtle',
        category: 'motivation',
        emoji: '🐢',
        text: 'Slow and steady still wins the race. Ask the turtle.'
    },
    {
        id: 'fun-bugs-scared',
        category: 'fun',
        emoji: '🐛',
        text: 'Fun fact: bugs are scared of people who track their time.'
    },
    {
        id: 'fun-sloths',
        category: 'fun',
        emoji: '🦥',
        text: 'Reminder: even sloths finish things. Eventually.'
    },
    {
        id: 'fun-idle-coffee',
        category: 'fun',
        emoji: '☕',
        text: 'Your coffee has been idle for 12 minutes. Just saying.'
    },
    {
        id: 'fun-stretch',
        category: 'fun',
        emoji: '🧘',
        text: 'Stretch break. Your back asked nicely.'
    },
    {
        id: 'fun-rubber-duck',
        category: 'fun',
        emoji: '🦆',
        text: 'Stuck? Explain it to a rubber duck. It never judges.'
    },
    {
        id: 'fun-cat-proud',
        category: 'fun',
        emoji: '🐱',
        text: "Your cat would be proud. Probably. It's hard to tell with cats."
    },
    {
        id: 'fun-hydration',
        category: 'fun',
        emoji: '💧',
        text: "Hydration check. Plants aren't the only ones who need water."
    },
    {
        id: 'fun-pizza',
        category: 'fun',
        emoji: '🍕',
        text: 'Unofficial fact: tasks feel 30% lighter after a slice of pizza.'
    },
    {
        id: 'fun-socks',
        category: 'fun',
        emoji: '🧦',
        text: "Fun fact: nobody can tell your socks don't match on a call."
    },
    {
        id: 'fun-trex',
        category: 'fun',
        emoji: '🦖',
        text: 'The T. rex had tiny arms and still got things done.'
    }
];

export function findSystemMessage(id) {
    return SYSTEM_MESSAGES.find((message) => message.id === id);
}

export function pickSystemMessage({ now = new Date(), recentIds = [], random = Math.random } = {}) {
    const eligible = SYSTEM_MESSAGES.filter(
        (message) =>
            message.category !== 'morning' || zonedParts(now.getTime()).hour < MORNING_END_HOUR
    );
    const fresh = eligible.filter((message) => !recentIds.includes(message.id));
    const pool = fresh.length > 0 ? fresh : eligible;

    return pool[Math.floor(random() * pool.length)];
}
