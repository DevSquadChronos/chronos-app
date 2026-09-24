import logoDark from '@/images/logo-dark.png';
import logoWhite from '@/images/logo-white.png';

export default function SignInBrandHeader() {
    return (
        <div className="mb-4 flex lg:hidden">
            <div className="flex items-center gap-3 dark:hidden">
                <div className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-indigo-800">
                    <img src={logoWhite} alt="" className="size-[33px]" />
                </div>
                <span className="text-xl font-bold text-slate-900">Chronos</span>
            </div>
            <div className="hidden items-center gap-3 dark:flex">
                <div className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-white">
                    <img src={logoDark} alt="" className="size-[33px]" />
                </div>
                <span className="text-xl font-bold text-white">Chronos</span>
            </div>
        </div>
    );
}
