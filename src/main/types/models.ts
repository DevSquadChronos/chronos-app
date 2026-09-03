export type SignInMethod = 'password' | 'google';

export interface Session {
    token: string;
    memberId: string;
    email: string;
    signInMethod: SignInMethod;
    createdAt: string;
}

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    signInMethod: SignInMethod | null;
}

export interface BackendMember {
    id: string | number;
    email: string;
}

export interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}
