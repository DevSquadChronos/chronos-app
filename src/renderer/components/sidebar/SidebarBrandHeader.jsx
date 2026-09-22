import AppLogo from '@/components/app-logo';

export default function SidebarBrandHeader() {
    return (
        <div className="relative isolate flex h-[68px] shrink-0 items-center overflow-hidden bg-indigo-950 px-5 py-4 [-webkit-app-region:drag] [.is-mac_&]:h-[88px] [.is-mac_&]:items-end">
            <div
                aria-hidden
                className="absolute -top-[171px] left-[170px] -z-10 size-[380px] rounded-full bg-indigo-700 opacity-55 blur-[40px]"
            />
            <div
                aria-hidden
                className="absolute top-[409px] -left-[110px] -z-10 size-[240px] rounded-full bg-indigo-600 opacity-40 blur-[28px]"
            />
            <div
                aria-hidden
                className="absolute top-[339px] left-[300px] -z-10 size-[120px] rounded-full bg-indigo-500 opacity-25 blur-[20px]"
            />

            <AppLogo variant="white" size="sm" />
        </div>
    );
}
