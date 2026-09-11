import type { SignInMethod } from '../../contracts/auth';

export interface Session {
    token: string;
    memberId: string;
    email: string;
    signInMethod: SignInMethod;
    createdAt: string;
}

export interface BackendMember {
    id: string | number;
    email: string;
}

export interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}
