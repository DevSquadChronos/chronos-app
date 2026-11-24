export function dailyGoalPercent(todayMs, goal) {
    return Math.round(
        (todayMs * goal.goalSecondsDenominator * 100) / (goal.goalSecondsNumerator * 1000)
    );
}

export function isWeekendGoal(goal) {
    const weekday = new Date(`${goal.date}T00:00:00Z`).getUTCDay();

    return weekday === 0 || weekday === 6;
}

function goalDayFormat(timezone, options) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, hourCycle: 'h23', ...options });
}

export function isGoalCurrent(goal, now = new Date()) {
    const today = goalDayFormat(goal.timezone, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);

    return today === goal.date;
}

export function msUntilGoalDayEnds(goal, now = new Date()) {
    const parts = Object.fromEntries(
        goalDayFormat(goal.timezone, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
            .formatToParts(now)
            .map(({ type, value }) => [type, Number(value)])
    );
    const elapsedMs =
        (parts.hour * 3600 + parts.minute * 60 + parts.second) * 1000 + now.getUTCMilliseconds();

    return 86_400_000 - elapsedMs;
}
