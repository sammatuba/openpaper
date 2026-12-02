'use client';

import { useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { PaperReader } from '@/components/PaperReader';

export default function PaperView() {
    const { id } = useParams<{ id: string }>();
    const params = useSearchParams();
    const { user } = useAuth();
    const router = useRouter();
    const reflectTool = useCallback((name: string) => {
        const url = new URL(window.location.href);
        if (url.searchParams.get('rsf') === name) return;
        url.searchParams.set('rsf', name);
        router.replace(url.pathname + url.search + url.hash, { scroll: false });
    }, [router]);
    return <div className="h-[calc(100dvh-64px)]">
        <PaperReader key={`${user?.id}:${id}`} id={id} initialTool={params.get('rsf')} uploadJobId={params.get('job_id')} onToolChange={reflectTool} />
    </div>;
}
