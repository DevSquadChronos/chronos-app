import { createContext, useContext, useEffect, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';

export function useOrganizationsState() {
    const [organizations, setOrganizations] = useState([]);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    useEffect(() => {
        let cancelled = false;

        window.api?.organizations.list().then((result) => {
            if (cancelled) {
                return;
            }

            if (!result?.ok) {
                setOrganizations([]);
                setStatus(LOAD_STATUS.ERROR);

                return;
            }

            const list = result.organizations;
            const initial = list.find((organization) => organization.isCurrent) ?? list[0];

            setOrganizations(list);
            setStatus(LOAD_STATUS.READY);
            setActiveOrganizationId(initial?.id ?? null);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    const activeOrganization =
        organizations.find((organization) => organization.id === activeOrganizationId) ?? null;
    const activeOrganizationSlug = activeOrganization?.slug ?? null;

    useEffect(() => {
        if (status !== LOAD_STATUS.READY) {
            return;
        }

        void window.api?.organizations?.setActive?.(activeOrganizationSlug);
    }, [status, activeOrganizationSlug]);

    return {
        organizations,
        status,
        activeOrganizationId,
        setActiveOrganizationId,
        activeOrganizationSlug
    };
}

export const OrganizationsContext = createContext(null);

export const OrganizationsProvider = OrganizationsContext.Provider;

export const useOrganizations = () => useContext(OrganizationsContext);
