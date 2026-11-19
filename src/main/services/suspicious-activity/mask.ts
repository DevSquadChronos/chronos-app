import { SUSPICIOUS_DETAIL_MAX_LENGTH } from '@/main/constants/suspicious-activity';

const MASK = '***';
const VALUE = String.raw`(?:'[^'\n]*'|"[^"\n]*"|(?:\\.|[^\s'"\\])+)`;

const URL_USER_INFO = /([a-z][a-z0-9+.-]{0,31}:\/\/)[^\s/@]{1,512}@/gi;
const AUTH_HEADER =
    /\b(Authorization|Proxy-Authorization|Cookie|X-Api-Key|X-Auth-Token)(\s*:\s*)[^'"\n]{1,4096}/gi;
const BEARER = /\b(Bearer)(\s+|\\ )[A-Za-z0-9._~+/=-]{1,4096}/g;
const CURL_USER = new RegExp(
    String.raw`(\bcurl\b[^\n|;]{0,512}?\s(?:-u|--user)(?:\s+|=))${VALUE}`,
    'gi'
);
const SECRET_FLAG = new RegExp(
    String.raw`(\s--?(?:password|passwd|pass|token|secret|api[-_]?key|access[-_]?token|client[-_]?secret|auth[-_]?token|auth)(?:=|\s+))${VALUE}`,
    'gi'
);
const ENV_ASSIGNMENT = new RegExp(String.raw`\b([A-Z_][A-Z0-9_]{0,127})=(${VALUE})`, 'g');
const SECRET_ENV_NAME = /TOKEN|SECRET|PASSWORD|PASSWD|PASS|API_?KEY|PRIVATE_KEY|CREDENTIAL|AUTH/;
const TOKEN_SHAPES = [
    /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
    /\bsk-[A-Za-z0-9_-]{16,}/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
    /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g
];

export function maskSecrets(command: string): string {
    let masked = command
        .replace(URL_USER_INFO, `$1${MASK}@`)
        .replace(AUTH_HEADER, `$1$2${MASK}`)
        .replace(BEARER, `$1 ${MASK}`)
        .replace(CURL_USER, `$1${MASK}`)
        .replace(SECRET_FLAG, `$1${MASK}`)
        .replace(ENV_ASSIGNMENT, (match, name: string) =>
            SECRET_ENV_NAME.test(name) ? `${name}=${MASK}` : match
        );

    for (const shape of TOKEN_SHAPES) {
        masked = masked.replace(shape, MASK);
    }

    return masked;
}

export function truncateDetail(text: string): string {
    const characters = Array.from(text);

    return characters.length <= SUSPICIOUS_DETAIL_MAX_LENGTH
        ? text
        : characters.slice(0, SUSPICIOUS_DETAIL_MAX_LENGTH).join('');
}
