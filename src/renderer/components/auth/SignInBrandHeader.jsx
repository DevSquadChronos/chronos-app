import AppLogo from '@/renderer/components/ui/app-logo';

export default function SignInBrandHeader() {
    return (
        <div className="mb-4 flex lg:hidden">
            <AppLogo variant="colored" className="dark:hidden" />
            <AppLogo variant="white" className="hidden dark:flex" />
        </div>
    );
}
