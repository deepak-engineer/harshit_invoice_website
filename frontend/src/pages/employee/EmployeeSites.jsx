import React, { useState, useEffect } from 'react';
import { MapPin, Search, CheckCircle, XCircle } from 'lucide-react';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Button } from '@astryxdesign/core/Button';
import { PageHeader, AppCard, StatusBadge, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { holidays2026 } from '../../utils/holidays2026';

const STATE_OPTIONS = [
    { value: '', label: 'All States' },
    ...Object.keys(holidays2026).sort().map((state) => ({ value: state, label: state })),
];

const EmployeeSites = () => {
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [searchState, setSearchState] = useState('');
    const [sites, setSites] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isAssigning, setIsAssigning] = useState(false);
    const [currentSiteId, setCurrentSiteId] = useState(null);

    const fetchCurrentSite = async () => {
        try {
            const res = await api.get('/me');
            if (res.data.site) {
                setCurrentSiteId(res.data.site.id);
            } else {
                setCurrentSiteId(null);
            }
        } catch (error) {
            console.error('Failed to fetch current site', error);
        }
    };

    const fetchSites = async () => {
        setLoading(true);
        try {
            const res = await api.get(`/me/sites?search=${encodeURIComponent(debouncedSearch)}&state=${encodeURIComponent(searchState)}`);
            setSites(res.data);
        } catch (error) {
            toast.error('Failed to load sites');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCurrentSite();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        fetchSites();
    }, [debouncedSearch, searchState]);

    const handleAssignSite = async (siteId) => {
        setIsAssigning(true);
        try {
            await api.post('/me/assign-site', { site_id: siteId });
            toast.success('Site assigned successfully!');
            setCurrentSiteId(siteId);
            fetchCurrentSite();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to assign site.');
        } finally {
            setIsAssigning(false);
        }
    };

    const handleUnassignSite = async () => {
        setIsAssigning(true);
        try {
            await api.post('/me/unassign-site');
            toast.success('Site un-picked successfully!');
            setCurrentSiteId(null);
            fetchCurrentSite();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to un-pick site.');
        } finally {
            setIsAssigning(false);
        }
    };

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            <PageHeader
                eyebrow="Site Directory"
                title="Pick a Site"
                subtitle="Search sites by branch code, name, or state and assign yourself to a location."
                icon={MapPin}
            />

            <AppCard padding={5}>
                <div className="flex flex-col sm:flex-row gap-3 mb-6">
                    <div className="flex-1">
                        <TextInput
                            type="search"
                            label="Search sites"
                            isLabelHidden
                            size="lg"
                            width="100%"
                            startIcon={<Search className="w-4 h-4" />}
                            placeholder="Search sites by Branch Code or Name..."
                            value={searchTerm}
                            onChange={(val) => setSearchTerm(val)}
                            hasClear
                        />
                    </div>
                    <div className="w-full sm:w-56 shrink-0">
                        <Selector
                            label="Filter by State"
                            isLabelHidden
                            size="lg"
                            width="100%"
                            hasSearch
                            value={searchState}
                            onChange={(val) => setSearchState(val)}
                            options={STATE_OPTIONS}
                            placeholder="All States"
                        />
                    </div>
                </div>

                <div className="space-y-3">
                    {loading ? (
                        <LoadingView label="Searching sites..." />
                    ) : sites.length > 0 ? (
                        sites.map((site) => {
                            const isCurrent = site.id === currentSiteId;
                            return (
                                <div
                                    key={site.id}
                                    className={`flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border transition-all ${
                                        isCurrent
                                            ? 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30'
                                            : 'bg-zinc-50/60 border-zinc-200/80 hover:border-zinc-300 dark:bg-white/[0.02] dark:border-white/10 dark:hover:border-white/20'
                                    }`}
                                >
                                    <div className="flex items-start gap-3.5 mb-3 sm:mb-0">
                                        <div
                                            className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${
                                                isCurrent
                                                    ? 'bg-emerald-100 border-emerald-200 text-emerald-700 dark:bg-emerald-500/20 dark:border-emerald-500/30 dark:text-emerald-300'
                                                    : 'bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-white/10 dark:text-zinc-300'
                                            }`}
                                        >
                                            <MapPin className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="font-display font-bold text-zinc-950 dark:text-zinc-50">
                                                {site.name}
                                            </h3>
                                            <p className="font-mono text-xs font-semibold text-[#3E0F8D] dark:text-[#9564DD] mt-0.5 mb-1">
                                                BRANCH: {site.code}
                                            </p>
                                            <p className="text-sm text-zinc-500 dark:text-zinc-400">
                                                {site.city ? `${site.city}, ` : ''}{site.state || site.address}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="shrink-0 flex flex-wrap items-center gap-2.5">
                                        {isCurrent ? (
                                            <>
                                                <StatusBadge
                                                    status="ACTIVE"
                                                    label="Currently Assigned"
                                                    icon={<CheckCircle className="w-3.5 h-3.5" />}
                                                />
                                                <Button
                                                    variant="destructive"
                                                    size="sm"
                                                    label="Un-pick"
                                                    icon={<XCircle className="w-4 h-4" />}
                                                    isDisabled={isAssigning}
                                                    onClick={handleUnassignSite}
                                                />
                                            </>
                                        ) : (
                                            <Button
                                                variant="primary"
                                                size="md"
                                                label="Pick"
                                                isDisabled={isAssigning}
                                                onClick={() => handleAssignSite(site.id)}
                                            />
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <EmptyView
                            icon={<MapPin className="w-10 h-10 text-zinc-400" />}
                            title="No sites found"
                            description="Try searching for a different branch code, name, or state."
                        />
                    )}
                </div>
            </AppCard>
        </div>
    );
};

export default EmployeeSites;
