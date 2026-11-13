import type { SuspiciousCommandRule } from '@/main/types/suspicious-activity';

const SHELL = String.raw`(?:sudo\s+)?(?:\S{0,64}\/)?(?:ba|z|da|k|fi)?sh\b`;
const INTERPRETER = String.raw`(?:sudo\s+)?(?:\S{0,64}\/)?(?:(?:ba|z|da|k|fi)?sh|python[0-9.]{0,4}|perl|ruby|node)\b`;
const SAME_COMMAND = String.raw`[^\n;|&]{0,512}`;
const ANY = String.raw`[^\n]{0,512}`;

function rule(id: string, name: string, alternatives: string[]): SuspiciousCommandRule {
    return { id, name, pattern: new RegExp(alternatives.join('|'), 'i') };
}

export const SUSPICIOUS_COMMAND_RULES: readonly SuspiciousCommandRule[] = [
    rule('download_and_execute', 'Downloaded script executed', [
        String.raw`\b(?:curl|wget)\b[^\n|]{0,512}\|\s*${INTERPRETER}`,
        String.raw`\b(?:ba|z)?sh\s+<\(\s*(?:curl|wget)\b`,
        String.raw`\b(?:ba|z)?sh\s+-c\s+["']?\$\(\s*(?:curl|wget)\b`
    ]),
    rule('chronos_tampering', 'Chronos stopped or removed', [
        String.raw`\b(?:kill|killall|pkill)\b${ANY}chronos`,
        String.raw`\blaunchctl\s+(?:unload|remove|bootout|disable)\b${ANY}chronos`,
        String.raw`\brm\b${SAME_COMMAND}(?:chronos\.app|application\\? support\/chronos|com\.devsquad\.chronos)`,
        String.raw`\bsqlite3\b${SAME_COMMAND}chronos\.sqlite3`
    ]),
    rule('history_tampering', 'Shell history cleared or disabled', [
        String.raw`\bhistory\s+-c\b`,
        String.raw`\bunset\s+HISTFILE\b`,
        String.raw`\bHISTFILE=\/dev\/null`,
        String.raw`\b(?:HISTSIZE|SAVEHIST|HISTFILESIZE)=0\b`,
        String.raw`\bset\s+\+o\s+history\b`,
        String.raw`\b(?:rm|truncate|shred)\b${SAME_COMMAND}_history\b`,
        String.raw`(?<!>)>(?!>)\s*\S{0,512}_history\b`
    ]),
    rule('security_disabled', 'macOS protection turned off', [
        String.raw`\bcsrutil\s+disable\b`,
        String.raw`\bspctl\s+(?:--master-disable|--global-disable)\b`,
        String.raw`\bsocketfilterfw\b${SAME_COMMAND}--setglobalstate\s+off\b`,
        String.raw`\bdefaults\s+write\s+\S{0,512}alf\s+globalstate\s+-int\s+0\b`
    ]),
    rule('reverse_shell', 'Reverse shell or raw listener', [
        String.raw`\b(?:nc|ncat|netcat)\b${SAME_COMMAND}\s-[a-z]{0,8}[ecl][a-z]{0,8}\b`,
        String.raw`\b(?:nc|ncat|netcat)\b${SAME_COMMAND}\s--(?:exec|sh-exec|lua-exec|listen)\b`,
        String.raw`\/dev\/tcp\/`,
        String.raw`\bbash\s+-i\s*>&`,
        String.raw`\bsocat\b${SAME_COMMAND}\bexec:`
    ]),
    rule('obfuscated_execution', 'Obfuscated payload executed', [
        String.raw`\bbase64\s+(?:-d|-D|--decode)\b[^\n|]{0,512}\|\s*${SHELL}`,
        String.raw`\beval\s+["']?\$\(${ANY}\bbase64\b`,
        String.raw`\bpython[0-9.]{0,4}\s+-c\b${ANY}\bexec\s*\(${ANY}b64decode`
    ]),
    rule('privilege_escalation', 'Administrator privileges gained', [
        String.raw`\bsudo\s+su\b`,
        String.raw`\bsudo\s+-[a-zA-Z]{0,7}[is]\b`,
        String.raw`\bsu\s+-`,
        String.raw`\bsu\s+root\b`,
        String.raw`\bdscl\b${ANY}\/Groups\/admin\b`,
        String.raw`\bdseditgroup\b${ANY}\badmin\b`
    ]),
    rule('system_log_tampering', 'System logs deleted or erased', [
        String.raw`\blog\s+erase\b`,
        String.raw`\b(?:rm|truncate|shred)\b${SAME_COMMAND}\/(?:private\/)?var\/(?:log\b|db\/diagnostics)`,
        String.raw`\b(?:rm|truncate|shred)\b${SAME_COMMAND}\.asl\b`
    ])
];
