export type SignInMethod = 'password' | 'google';

export interface Session {
    token: string;
    memberId: string;
    email: string;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod;
    createdAt: string;
}

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod | null;
}

export interface BackendMember {
    id: string | number;
    email: string;
    name?: string | null;
    avatar?: string | null;
}

export interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}

export interface OrganizationSummary {
    id: number;
    slug: string;
    name: string;
    role: string;
    isCurrent: boolean;
}

export interface WorkspaceTaskProject {
    id: number;
    name: string;
}

export interface WorkspaceTask {
    id: number;
    title: string;
    project: WorkspaceTaskProject;
}
