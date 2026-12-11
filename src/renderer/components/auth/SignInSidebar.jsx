import { useTranslation } from 'react-i18next';
import logoMark from '@/renderer/images/logo-mark.png';

const BRAND_BACKGROUND =
    'radial-gradient(120% 60% at 0% 0%, rgba(122, 52, 173, 0.55), transparent 60%), radial-gradient(90% 50% at 100% 100%, rgba(42, 11, 110, 0.7), transparent 70%), linear-gradient(180deg, #140b2e 0%, var(--color-oxford) 55%)';

const MARK_STYLE = {
    mask: `url(${logoMark}) center / contain no-repeat`,
    backgroundImage:
        'linear-gradient(110deg, #c9c9d0 0%, #f7f7f9 20%, #9d9da7 38%, #e9e9ed 46%, #ffffff 50%, #b3b3bc 58%, #ededf0 80%, #bdbdc5 100%)',
    backgroundSize: '260% 100%'
};

export default function SignInSidebar() {
    const { t } = useTranslation();

    return (
        <aside
            className="relative isolate flex flex-col gap-10 overflow-hidden p-7 text-[#E7E3F0] min-[900px]:px-[42px] min-[900px]:pt-[42px] min-[900px]:pb-10"
            style={{ background: BRAND_BACKGROUND }}
        >
            <div
                aria-hidden
                className="pointer-events-none absolute top-[58%] -right-[40%] -left-[40%] -z-10 h-[420px] -rotate-12 rounded-[50%] border-t border-[rgba(212,196,234,0.12)] bg-[linear-gradient(180deg,rgba(95,32,135,0.2),transparent_60%)]"
            />

            <span
                role="img"
                aria-label="Chronos"
                className="flex items-center gap-3 whitespace-nowrap perspective-[260px]"
            >
                <span
                    className="block aspect-[1024/982] w-11 shrink-0 motion-safe:animate-logo-mark"
                    style={MARK_STYLE}
                />
                <span className="bg-[linear-gradient(160deg,#ffffff_0%,#e4e4e9_18%,#9d9da7_42%,#f6f6f8_56%,#b3b3bc_74%,#ededf0_100%)] bg-clip-text text-[26px] leading-none font-extrabold tracking-[-0.035em] text-transparent">
                    Chronos
                </span>
            </span>

            <div className="flex flex-col gap-[18px] min-[900px]:my-auto">
                <h2 className="text-[34px] leading-[1.08] font-extrabold tracking-[-0.035em] text-balance text-white min-[900px]:text-[46px]">
                    {t('Every hour, accounted for.')}
                </h2>
                <span
                    aria-hidden
                    className="h-0.5 w-14 bg-electric shadow-[0_0_12px_rgba(83,244,255,0.7)]"
                />
                <p className="max-w-[34ch] text-[17px] leading-[1.6] text-pretty text-[#D9D4E6]">
                    {t('Chronos turns tracked time into clarity — for you and your whole team.')}
                </p>
            </div>

            <p className="border-t border-[rgba(212,196,234,0.14)] pt-6 text-[13px] text-[#B8BCCB]">
                {t('Built for teams like DevSquad')}
            </p>
        </aside>
    );
}
