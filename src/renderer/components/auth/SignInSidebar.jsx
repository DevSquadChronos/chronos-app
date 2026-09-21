import logoDark from '@/images/logo-dark.png';

export default function SignInSidebar() {
    return (
        <div className="relative isolate hidden w-[400px] shrink-0 flex-col justify-between overflow-hidden bg-indigo-950 px-10 py-11 text-white lg:flex">
            <div
                aria-hidden
                className="absolute -top-[150px] left-[170px] -z-10 size-[380px] rounded-full bg-indigo-700 opacity-55 blur-[40px]"
            />
            <div
                aria-hidden
                className="absolute top-[430px] -left-[110px] -z-10 size-[240px] rounded-full bg-indigo-600 opacity-40 blur-[28px]"
            />
            <div
                aria-hidden
                className="absolute top-[360px] left-[300px] -z-10 size-[120px] rounded-full bg-indigo-500 opacity-25 blur-[20px]"
            />

            <div className="flex items-center gap-3">
                <div className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-white">
                    <img src={logoDark} alt="" className="size-[33px]" />
                </div>
                <span className="text-xl font-bold text-white">Chronos</span>
            </div>

            <div className="flex flex-col gap-4">
                <h1 className="text-3xl leading-tight font-semibold tracking-tight">
                    Every hour,
                    <br />
                    accounted for.
                </h1>
                <p className="text-base text-white/70">
                    Chronos turns tracked time into clarity — for you and your whole team.
                </p>
            </div>

            <div className="flex flex-col gap-3.5">
                <div className="h-px w-full bg-white/15" />
                <p className="text-sm font-medium text-white/70">Built for teams like DevSquad</p>
            </div>
        </div>
    );
}
