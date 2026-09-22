import ProfileDropdown from './ProfileDropdown';

export default function SidebarFooter({ email, name, avatar, dark, onToggleDark, onSignedOut }) {
    return (
        <div className="p-2 pb-4">
            <ProfileDropdown
                email={email}
                name={name}
                avatar={avatar}
                dark={dark}
                onToggleDark={onToggleDark}
                onSignedOut={onSignedOut}
            />
        </div>
    );
}
