import { HISTORY_MAX_LINE_LENGTH } from '@/main/constants/suspicious-activity';
import { SUSPICIOUS_COMMAND_RULES } from '@/main/constants/suspicious-commands';
import type { SuspiciousCommandRule } from '@/main/types/suspicious-activity';

export function matchSuspiciousCommand(command: string): SuspiciousCommandRule | null {
    if (command.length > HISTORY_MAX_LINE_LENGTH) {
        return null;
    }

    return SUSPICIOUS_COMMAND_RULES.find((rule) => rule.pattern.test(command)) ?? null;
}
