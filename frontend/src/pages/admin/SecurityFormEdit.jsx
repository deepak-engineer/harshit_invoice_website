import React, { useState, useEffect } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { AppModal, LoadingView, PageHeader } from '../../components/ui/AstryxUI';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Trash2, Plus, Save, ArrowLeft, Printer } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { holidays2026 } from '../../utils/holidays2026';

// Fixed Sections Configuration
const FIXED_SECTIONS = {
    'Branch Outside': ['Camera', 'Shutter', 'M.S Main Door', 'Hotter DSC', 'Hotter Fire'],
    'ATM Inside': ['M.S', 'Shutter Removal', 'PIR', 'G.B.D', 'Sesmic', 'Camera', 'Panic', 'S.D', 'M.S Bank to ATM', '2 Way'],
    'Branch Lobby': ['PIR', 'Camera', 'Hotter DSC', 'Hotter Fire', 'Panic', 'S.D', 'R.I', 'Fire Panel', 'Fire Battery', 'MCB', '2 Way'],
    'Vault Room': ['M.S', 'PIR', 'V.D', 'Sesmic', 'Camera'],
    'Gold Loan': ['PIR', 'Camera', 'V.D', 'EM Lock', 'Push Button', 'S.D', 'Panic'],
    'Cash Counter': ['Panic', 'Camera', 'PIR', 'S.D'],
    'BM Cabin': ['S.D', 'Panic'],
    'Server Room': ['Camera', 'M.S Door', 'DSC Panel', 'DSC Battery', 'S.D', 'E.M Lock', 'Keypad', 'Push Button']
};

const SecurityFormEdit = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const isEdit = Boolean(id);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    
    // Auto-focus helper for mobile UX
    const handleQtyInputAndNext = (e, callback) => {
        const val = e.target.value;
        callback(val);
        
        // Auto jump if a single digit is entered (since most quantities are 1-9)
        if (val !== '' && val.length === 1) {
            const inputs = Array.from(document.querySelectorAll('.qty-input'));
            const index = inputs.indexOf(e.target);
            if (index > -1 && index < inputs.length - 1) {
                // small timeout ensures the current render cycle finishes
                setTimeout(() => inputs[index + 1].focus(), 10);
            }
        }
    };
    
    const [equipmentMaster, setEquipmentMaster] = useState([]);
    
    const [formData, setFormData] = useState({
        branch_code: '',
        address: '',
        state: ''
    });

    // State for fixed sections
    const [sections, setSections] = useState({});
    
    // State for dynamic lists
    const [requirements, setRequirements] = useState([]);
    const [installations, setInstallations] = useState([]);
    
    // Dropdown selection states
    const [reqSelectedEq, setReqSelectedEq] = useState('');
    const [reqQty, setReqQty] = useState(0);
    const [instSelectedEq, setInstSelectedEq] = useState('');
    const [instQty, setInstQty] = useState(0);

    // State for fixed sections add dropdowns
    const [fixedAddState, setFixedAddState] = useState({});
    
    // State for section configurations (Merged, Not Available)
    const [sectionConfigs, setSectionConfigs] = useState({});

    // State for custom equipment modal
    const [showCustomModal, setShowCustomModal] = useState(false);
    const [customEqName, setCustomEqName] = useState('');
    const [isCreatingCustom, setIsCreatingCustom] = useState(false);

    const fetchEquipmentMaster = async () => {
        try {
            const eqRes = await api.get('/security-equipment');
            let eqList = Array.isArray(eqRes.data) && eqRes.data.length > 0 ? eqRes.data : [];
            
            if (eqList.length === 0) {
                toast.error("Using default equipment list. (Database tables may be missing)");
                const defaultNames = Array.from(new Set([
                    'Camera', 'Shutter', 'M.S Main Door', 'Hotter DSC', 'Hotter Fire', 
                    'M.S', 'Shutter Removal', 'PIR', 'G.B.D', 'Sesmic', 'Panic', 'S.D', 
                    'M.S Bank to ATM', '2 Way', 'R.I', 'Fire Panel', 'Fire Battery', 
                    'MCB', 'V.D', 'EM Lock', 'Push Button', 'Keypad', 'DSC Panel', 
                    'DSC Battery', 'E.M Lock', 'M.S Door'
                ])).sort();
                eqList = defaultNames.map((name, i) => ({ id: i + 1000, name: name }));
            }
            setEquipmentMaster(eqList);
            return eqList;
        } catch (error) {
            console.error(error);
            return [];
        }
    };

    const handleCreateCustomEq = async () => {
        if (!customEqName.trim()) {
            toast.error("Please enter an equipment name");
            return;
        }
        setIsCreatingCustom(true);
        try {
            const res = await api.post('/security-equipment', { name: customEqName.trim() });
            toast.success("Custom equipment created!");
            await fetchEquipmentMaster(); // Refresh list
            setCustomEqName('');
            setShowCustomModal(false);
        } catch (error) {
            toast.error(error.response?.data?.error || "Failed to create equipment");
        } finally {
            setIsCreatingCustom(false);
        }
    };

    useEffect(() => {
        const initData = async () => {
            try {
                // 1. Fetch master equipment
                const eqList = await fetchEquipmentMaster();
                
                // Initialize default sections state (qty = 0)
                const initialSections = {};
                Object.keys(FIXED_SECTIONS).forEach(secName => {
                    initialSections[secName] = FIXED_SECTIONS[secName].map(eqName => {
                        const eqObj = eqList.find(e => e.name === eqName);
                        return {
                            equipment_id: eqObj ? eqObj.id : null,
                            equipment_name: eqName,
                            quantity: 0
                        };
                    });
                });

                if (isEdit) {
                    const formRes = await api.get(`/security-forms/${id}`);
                    const data = formRes.data;
                    
                    setFormData({ branch_code: data.branch_code, address: data.address, state: data.state || '' });
                    
                    if (data.section_configs) {
                        setSectionConfigs(data.section_configs);
                    }
                    
                    // Merge saved sections with defaults
                    if (data.sections) {
                        Object.keys(initialSections).forEach(secName => {
                            if (data.sections[secName]) {
                                initialSections[secName] = initialSections[secName].map(item => {
                                    const savedItem = data.sections[secName].find(s => s.equipment_id === item.equipment_id);
                                    return savedItem ? { ...item, quantity: savedItem.quantity } : item;
                                });
                            }
                        });
                    }
                    setRequirements(data.requirements || []);
                    setInstallations(data.installations || []);
                }
                
                setSections(initialSections);
            } catch (error) {
                toast.error('Failed to load data');
                console.error(error);
            } finally {
                setLoading(false);
                if (new URLSearchParams(location.search).get('print') === 'true') {
                    setTimeout(() => window.print(), 500);
                }
            }
        };
        initData();
        
    }, [id, isEdit, location.search]);

    useEffect(() => {
        // Update document title for print header and file download name
        const originalTitle = document.title;
        document.title = formData.branch_code ? `${formData.branch_code}-equipment-checklist` : "equipment-checklist";
        return () => {
            document.title = originalTitle;
        };
    }, [formData.branch_code]);

    const handleSectionQtyChange = (sectionName, equipmentName, newQty) => {
        let val = parseInt(newQty);
        if (isNaN(val) || val < 0) val = 0;
        
        setSections(prev => ({
            ...prev,
            [sectionName]: prev[sectionName].map(item => 
                item.equipment_name === equipmentName ? { ...item, quantity: val } : item
            )
        }));
    };

    // Add to Dynamic List
    const handleAddDynamic = (type) => {
        const selectedId = type === 'req' ? reqSelectedEq : instSelectedEq;
        const qty = type === 'req' ? parseInt(reqQty) : parseInt(instQty);
        
        if (!selectedId) {
            toast.error('Please select equipment');
            return;
        }
        if (isNaN(qty) || qty <= 0) {
            toast.error('Quantity must be greater than 0');
            return;
        }

        const eqObj = equipmentMaster.find(e => e.id == selectedId);
        if (!eqObj) return;

        const newItem = {
            equipment_id: eqObj.id,
            equipment_name: eqObj.name,
            quantity: qty
        };

        const listState = type === 'req' ? requirements : installations;
        const setListState = type === 'req' ? setRequirements : setInstallations;

        // Check for duplicates
        const existingIndex = listState.findIndex(item => item.equipment_id === eqObj.id);
        if (existingIndex >= 0) {
            const updated = [...listState];
            updated[existingIndex].quantity += qty;
            setListState(updated);
            toast.success(`Merged with existing ${eqObj.name} (New Qty: ${updated[existingIndex].quantity})`);
        } else {
            setListState([...listState, newItem]);
        }

        // Reset inputs
        if (type === 'req') {
            setReqSelectedEq('');
            setReqQty(0);
        } else {
            setInstSelectedEq('');
            setInstQty(0);
        }
    };

    const handleRemoveDynamic = (type, equipmentId) => {
        if (type === 'req') {
            setRequirements(requirements.filter(i => i.equipment_id !== equipmentId));
        } else {
            setInstallations(installations.filter(i => i.equipment_id !== equipmentId));
        }
    };
    
    const handleDynamicQtyChange = (type, equipmentId, newQty) => {
        let val = parseInt(newQty);
        if (isNaN(val) || val < 0) val = 0;
        
        const listState = type === 'req' ? requirements : installations;
        const setListState = type === 'req' ? setRequirements : setInstallations;
        
        setListState(listState.map(item => 
            item.equipment_id === equipmentId ? { ...item, quantity: val } : item
        ));
    };

    const basePath = window.location.pathname.startsWith('/employee') ? '/employee' : '/admin';

    const handleSave = async () => {
        if (!formData.branch_code) {
            toast.error('Branch code is required');
            return;
        }

        setSaving(true);
        const payload = {
            branch_code: formData.branch_code,
            address: formData.address,
            state: formData.state,
            sections,
            section_configs: sectionConfigs,
            requirements,
            installations
        };

        try {
            if (isEdit) {
                await api.put(`/security-forms/${id}`, payload);
                toast.success('Form updated successfully');
            } else {
                const res = await api.post('/security-forms', payload);
                toast.success('Form created successfully');
                navigate(`${basePath}/security-requirements/${res.data.id}/edit`);
            }
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to save form');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <LoadingView label="Loading security checklist..." />;
    }

    // Helper to render a Section Box
    const renderFixedSection = (title) => {
        const items = sections[title] || [];
        const addState = fixedAddState[title] || { selectedEq: '', qty: '' };
        
        const handleAddToFixed = () => {
            if (!addState.selectedEq) {
                toast.error('Please select equipment');
                return;
            }
            const qty = parseInt(addState.qty);
            if (isNaN(qty) || qty <= 0) {
                toast.error('Quantity must be greater than 0');
                return;
            }

            const eqObj = equipmentMaster.find(e => e.id == addState.selectedEq);
            if (!eqObj) return;

            setSections(prev => {
                const currentList = prev[title] || [];
                const existingIndex = currentList.findIndex(i => i.equipment_name === eqObj.name);
                
                let updatedList = [...currentList];
                if (existingIndex >= 0) {
                    updatedList[existingIndex].quantity += qty;
                    toast.success(`Merged with existing ${eqObj.name}`);
                } else {
                    updatedList.push({
                        equipment_id: eqObj.id,
                        equipment_name: eqObj.name,
                        quantity: qty
                    });
                }
                return { ...prev, [title]: updatedList };
            });

            // Reset
            setFixedAddState(prev => ({ ...prev, [title]: { selectedEq: '', qty: '' } }));
        };

        const handleRemoveFromFixed = (eqName) => {
            setSections(prev => ({
                ...prev,
                [title]: prev[title].filter(i => i.equipment_name !== eqName)
            }));
        };

        const handleSectionConfigChange = (field, value) => {
            setSectionConfigs(prev => ({
                ...prev,
                [title]: {
                    ...prev[title],
                    [field]: value
                }
            }));
        };

        const config = sectionConfigs[title] || { status: 'AVAILABLE', mergedWith: '' };

        const mergedIntoThis = Object.entries(sectionConfigs)
            .filter(([sec, conf]) => conf.status === 'MERGED' && conf.mergedWith === title)
            .map(([sec]) => sec);

        const displayTitle = mergedIntoThis.length > 0 
            ? `${title} / ${mergedIntoThis.join(' / ')}` 
            : title;

        return (
            <div className={`rounded-2xl border border-zinc-200/85 bg-white shadow-card dark:border-white/10 dark:bg-[#121216] overflow-hidden print:border-[1.5px] print:border-black print:rounded print:shadow-none print:break-inside-avoid ${config.status === 'MERGED' ? 'print:hidden' : ''}`}>
                <div className="bg-zinc-50/80 dark:bg-white/[0.03] px-4 py-2.5 border-b border-zinc-200/80 dark:border-white/10 font-display font-semibold text-zinc-900 dark:text-zinc-100 text-sm tracking-wide flex flex-wrap justify-between items-center gap-2 print:py-0.5 print:px-1.5 print:text-[11px] print:font-bold print:uppercase print:border-b-[1px] print:border-black print:bg-gray-100 print:!text-black">
                    <span>
                        {displayTitle}
                        {config.status === 'NOT_AVAILABLE' && <span className="text-zinc-900 dark:text-zinc-100 print:!text-black ml-2">(Not Available)</span>}
                        {config.status === 'MERGED' && <span className="text-[#3E0F8D] dark:text-[#9564DD] ml-2">(Merged {config.mergedWith ? `with ${config.mergedWith}` : ''})</span>}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 print:hidden">
                        <div className="w-40">
                            <Selector
                                label={`${title} section status`}
                                isLabelHidden
                                size="sm"
                                width="100%"
                                value={config.status || 'AVAILABLE'}
                                onChange={(val) => handleSectionConfigChange('status', val || 'AVAILABLE')}
                                options={[
                                    { value: 'AVAILABLE', label: 'Available' },
                                    { value: 'NOT_AVAILABLE', label: 'Not Available (N/A)' },
                                    { value: 'MERGED', label: 'Merged' },
                                ]}
                            />
                        </div>
                        {config.status === 'MERGED' && (
                            <div className="w-40">
                                <Selector
                                    label={`Merge ${title} with`}
                                    isLabelHidden
                                    size="sm"
                                    width="100%"
                                    value={config.mergedWith || ''}
                                    onChange={(val) => handleSectionConfigChange('mergedWith', val)}
                                    options={[
                                        { value: '', label: 'Merge with...' },
                                        ...Object.keys(FIXED_SECTIONS)
                                            .filter((s) => s !== title)
                                            .map((s) => ({ value: s, label: s })),
                                    ]}
                                />
                            </div>
                        )}
                    </div>
                </div>

                {(!config.status || config.status === 'AVAILABLE') ? (
                    <div className="p-3 grid grid-cols-2 gap-2.5 print:p-1 print:flex print:flex-col print:space-y-[1px] print:gap-0">
                        {items.map((item, idx) => (
                            <div key={idx} className="flex flex-col justify-between bg-zinc-50/70 dark:bg-white/[0.03] p-2.5 rounded-xl border border-zinc-200/75 dark:border-white/10 text-sm print:flex-row print:!bg-gray-200 print:!border-none print:px-1 print:py-[1px] print:text-[11px] print:leading-tight print:!rounded-[2px] print:items-center">
                                <span className="text-zinc-800 dark:text-zinc-200 font-semibold text-xs mb-2 line-clamp-2 print:text-[11px] print:font-bold print:!text-black print:mb-0 print:line-clamp-none print:px-1" title={item.equipment_name}>{item.equipment_name}</span>
                                <div className="flex items-center justify-between shrink-0 print:justify-end print:space-x-1">
                                    <span className="text-zinc-400 font-mono text-[10px] uppercase font-bold print:hidden">Qty</span>
                                    <div className="flex items-center space-x-1">
                                        <input
                                            type="number"
                                            min="0"
                                            value={item.quantity === 0 ? '' : item.quantity}
                                            onChange={(e) => handleQtyInputAndNext(e, (val) => handleSectionQtyChange(title, item.equipment_name, val))}
                                            placeholder="0"
                                            className="qty-input w-full max-w-[3.5rem] h-8 text-center rounded-lg border border-zinc-300 bg-white font-mono text-sm font-bold text-zinc-900 outline-none focus:border-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white/40 print:w-6 print:h-4 print:text-[11px] print:font-bold print:!text-black print:border-none print:p-0 print:text-center print:!bg-white print:!rounded-[2px] print:shadow-sm"
                                        />
                                        <span className="print:hidden">
                                            <IconButton
                                                variant="ghost"
                                                size="sm"
                                                label={`Remove ${item.equipment_name}`}
                                                icon={<Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />}
                                                onClick={() => handleRemoveFromFixed(item.equipment_name)}
                                            />
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}

                        {/* Add New Item UI - Hidden in Print */}
                        <div className="col-span-2 mt-1 pt-3 border-t border-zinc-200/70 dark:border-white/10 flex flex-col gap-1.5 print:hidden">
                            <div className="flex flex-col sm:flex-row gap-2">
                                <div className="flex-1 min-w-0">
                                    <Selector
                                        label={`Add equipment to ${title}`}
                                        isLabelHidden
                                        size="sm"
                                        width="100%"
                                        hasSearch
                                        placeholder="Add Equipment..."
                                        value={addState.selectedEq ? String(addState.selectedEq) : ''}
                                        onChange={(val) => setFixedAddState((prev) => ({ ...prev, [title]: { ...addState, selectedEq: val } }))}
                                        options={[
                                            { value: '', label: 'Add Equipment...' },
                                            ...equipmentMaster.map((eq) => ({ value: String(eq.id), label: eq.name })),
                                        ]}
                                    />
                                </div>
                                <div className="flex items-center space-x-2">
                                    <input
                                        type="number"
                                        min="0"
                                        placeholder="Qty"
                                        value={addState.qty === 0 ? '' : addState.qty}
                                        onChange={(e) => setFixedAddState((prev) => ({ ...prev, [title]: { ...addState, qty: e.target.value } }))}
                                        className="w-16 h-8 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 px-1 font-mono text-center text-xs font-bold text-zinc-900 dark:text-zinc-100 outline-none focus:border-zinc-900 dark:focus:border-white/40"
                                    />
                                    <IconButton
                                        variant="secondary"
                                        size="sm"
                                        label="Add Item"
                                        tooltip="Add Item"
                                        icon={<Plus className="w-4 h-4" />}
                                        onClick={handleAddToFixed}
                                    />
                                </div>
                            </div>
                            <div className="self-start">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    label="+ Create custom item"
                                    onClick={() => setShowCustomModal(true)}
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="p-4 text-center text-sm text-zinc-800 dark:text-zinc-200 bg-zinc-50/60 dark:bg-white/[0.02] print:hidden border-t border-dashed border-zinc-200 dark:border-white/10 font-medium">
                        {config.status === 'NOT_AVAILABLE'
                            ? 'This section has been marked as Not Available (N/A).'
                            : `This section is merged into ${config.mergedWith || 'another section'}.`}
                    </div>
                )}
            </div>
        );
    };

    const renderDynamicSection = (title, type) => {
        const list = type === 'req' ? requirements : installations;
        const selectedEq = type === 'req' ? reqSelectedEq : instSelectedEq;
        const qty = type === 'req' ? reqQty : instQty;
        const setSelectedEq = type === 'req' ? setReqSelectedEq : setInstSelectedEq;
        const setQty = type === 'req' ? setReqQty : setInstQty;

        return (
            <div className={`rounded-2xl border border-zinc-200/85 bg-white shadow-card dark:border-white/10 dark:bg-[#121216] overflow-hidden print:border-[1.5px] print:border-black print:rounded print:shadow-none print:break-inside-avoid ${list.length === 0 ? 'print:hidden' : ''}`}>
                <div className="bg-zinc-50/80 dark:bg-white/[0.03] px-4 py-3 border-b border-zinc-200/80 dark:border-white/10 print:py-0.5 print:px-1.5 print:border-b-[1px] print:border-black print:bg-gray-100">
                    <h3 className="font-display font-bold text-[#3E0F8D] dark:text-[#9564DD] print:!text-black print:text-[11px] print:uppercase">{title}</h3>
                </div>
                <div className="p-4 space-y-4 print:p-1 print:space-y-[1px]">
                    <div className="flex flex-col gap-2 print:hidden">
                        <div className="flex flex-col sm:flex-row gap-2">
                            <div className="flex-1 min-w-0">
                                <Selector
                                    label={`Select equipment for ${title}`}
                                    isLabelHidden
                                    size="md"
                                    width="100%"
                                    hasSearch
                                    placeholder="Select Equipment..."
                                    value={selectedEq ? String(selectedEq) : ''}
                                    onChange={(val) => setSelectedEq(val)}
                                    options={[
                                        { value: '', label: 'Select Equipment...' },
                                        ...equipmentMaster.map((eq) => ({ value: String(eq.id), label: eq.name })),
                                    ]}
                                />
                            </div>
                            <div className="flex items-center space-x-2">
                                <input
                                    type="number"
                                    min="0"
                                    placeholder="Qty"
                                    value={qty === 0 ? '' : qty}
                                    onChange={(e) => setQty(e.target.value)}
                                    className="w-16 h-9 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 px-2 font-mono text-center text-sm font-bold text-zinc-900 dark:text-zinc-100 outline-none focus:border-zinc-900 dark:focus:border-white/40"
                                />
                                <IconButton
                                    variant="primary"
                                    size="md"
                                    label={`Add to ${title}`}
                                    icon={<Plus className="w-4 h-4" />}
                                    onClick={() => handleAddDynamic(type)}
                                />
                            </div>
                        </div>
                        <div className="self-start">
                            <Button
                                variant="ghost"
                                size="sm"
                                label="+ Can't find it? Create custom item"
                                onClick={() => setShowCustomModal(true)}
                            />
                        </div>
                    </div>

                    {list.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5 mt-4 pt-4 border-t border-zinc-200/70 dark:border-white/10 print:mt-0 print:pt-0 print:border-none print:flex print:flex-col print:space-y-[1px] print:gap-0">
                            {list.map((item, idx) => (
                                <div key={idx} className="flex flex-col justify-between bg-zinc-50/70 dark:bg-white/[0.03] p-2.5 rounded-xl border border-zinc-200/75 dark:border-white/10 text-sm print:flex-row print:!bg-gray-200 print:!border-none print:px-1 print:py-[1px] print:text-[11px] print:leading-tight print:!rounded-[2px] print:items-center">
                                    <span className="text-zinc-800 dark:text-zinc-200 font-semibold text-xs mb-2 line-clamp-2 print:text-[11px] print:font-bold print:!text-black print:mb-0 print:line-clamp-none print:px-1">{item.equipment_name}</span>
                                    <div className="flex items-center justify-between shrink-0 print:justify-end print:space-x-1">
                                        <span className="text-zinc-400 font-mono text-[10px] uppercase font-bold print:hidden">Qty</span>
                                        <div className="flex items-center space-x-1">
                                            <input
                                                type="number"
                                                min="0"
                                                value={item.quantity === 0 ? '' : item.quantity}
                                                onChange={(e) => handleQtyInputAndNext(e, (val) => handleDynamicQtyChange(type, item.equipment_id, val))}
                                                className="qty-input w-full max-w-[3.5rem] h-8 text-center rounded-lg border border-zinc-300 bg-white font-mono text-sm font-bold text-zinc-900 outline-none focus:border-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white/40 print:w-6 print:h-4 print:text-[11px] print:font-bold print:!text-black print:border-none print:p-0 print:text-center print:!bg-white print:!rounded-[2px] print:shadow-sm"
                                            />
                                            <span className="print:hidden">
                                                <IconButton
                                                    variant="ghost"
                                                    size="sm"
                                                    label={`Remove ${item.equipment_name}`}
                                                    icon={<Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />}
                                                    onClick={() => handleRemoveDynamic(type, item.equipment_id)}
                                                />
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                    {list.length === 0 && (
                        <p className="text-xs font-mono text-zinc-400 text-center italic py-2 print:hidden">No items added yet</p>
                    )}
                </div>
            </div>
        );
    };

    // Calculate Totals
    const calculateTotals = () => {
        let existingEqBreakdown = {};
        let reqEqBreakdown = {};
        let instEqBreakdown = {};
        let fixed = 0;
        let req = 0;
        let inst = 0;
        
        const getSummaryName = (name) => {
            if (!name) return '';
            if (name === 'M.S Bank to ATM') return name;
            if (name.includes('M.S')) return 'M.S';
            return name;
        };
        
        Object.values(sections).forEach(sec => {
            sec.forEach(item => {
                let qty = parseInt(item.quantity) || 0;
                if (qty > 0) {
                    const summaryName = getSummaryName(item.equipment_name);
                    existingEqBreakdown[summaryName] = (existingEqBreakdown[summaryName] || 0) + qty;
                    fixed += qty;
                }
            });
        });
        
        requirements.forEach(item => {
            let qty = parseInt(item.quantity) || 0;
            if (qty > 0) {
                const summaryName = getSummaryName(item.equipment_name);
                reqEqBreakdown[summaryName] = (reqEqBreakdown[summaryName] || 0) + qty;
                req += qty;
            }
        });
        
        installations.forEach(item => {
            let qty = parseInt(item.quantity) || 0;
            if (qty > 0) {
                const summaryName = getSummaryName(item.equipment_name);
                instEqBreakdown[summaryName] = (instEqBreakdown[summaryName] || 0) + qty;
                inst += qty;
            }
        });
        
        return { existingEqBreakdown, reqEqBreakdown, instEqBreakdown, fixed, req, inst, all: fixed + req + inst };
    };
    const totals = calculateTotals();

    return (
        <div id="printable-security-form" className="space-y-6 pb-24">
            <div className="print:hidden">
                <PageHeader
                    eyebrow="Security Checklist"
                    title={isEdit ? 'Edit Security Requirement' : 'New Security Requirement'}
                    subtitle="Record zone equipment inventory, faults, and requirements for PDF print handover."
                    actions={
                        <div className="flex items-center gap-2.5">
                            <IconButton
                                variant="secondary"
                                size="md"
                                label="Back to checklist directory"
                                icon={<ArrowLeft className="w-4 h-4" />}
                                onClick={() => navigate(`${basePath}/security-requirements`)}
                            />
                            {isEdit && (
                                <Button
                                    variant="secondary"
                                    size="md"
                                    label="Download PDF"
                                    icon={<Printer className="w-4 h-4" />}
                                    onClick={() => window.print()}
                                />
                            )}
                        </div>
                    }
                />
            </div>

            {/* Print Only Heading */}
            <h1 className="hidden print:block text-center text-lg font-extrabold text-black uppercase tracking-widest mb-1.5 border-b-[1.5px] border-black pb-1">
                Equipment Checklist {formData.branch_code && `- ${formData.branch_code}`}
            </h1>

            {/* Top Branch Info */}
            <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 shadow-card dark:border-white/10 dark:bg-[#121216] print:p-2 print:border-[1.5px] print:border-black print:!rounded-sm print:shadow-none print:!bg-white print:break-inside-avoid print:!text-black">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 print:hidden">
                    <TextInput
                        label="Branch Code"
                        size="lg"
                        width="100%"
                        value={formData.branch_code}
                        onChange={(val) => setFormData({ ...formData, branch_code: val })}
                        placeholder="Enter Branch Code"
                    />
                    <TextArea
                        label="Address"
                        rows={2}
                        width="100%"
                        value={formData.address}
                        onChange={(val) => setFormData({ ...formData, address: val })}
                        placeholder="Enter Full Address"
                    />
                    <Selector
                        label="State"
                        size="lg"
                        width="100%"
                        hasSearch
                        placeholder="Select State"
                        value={formData.state || ''}
                        onChange={(val) => setFormData({ ...formData, state: val })}
                        options={[
                            { value: '', label: 'Select State' },
                            ...Object.keys(holidays2026).map((st) => ({ value: st, label: st })),
                        ]}
                    />
                </div>
                <div className="hidden print:grid print:grid-cols-3 print:gap-2">
                    <div className="print:flex print:items-center print:border-b-[1px] print:border-gray-300 print:pb-1.5">
                        <span className="print:text-[13px] print:font-bold print:!text-black print:w-28 uppercase">Branch Code:</span>
                        <span className="font-mono print:text-[13px] print:!text-black print:font-bold print:flex-1">{formData.branch_code || '-'}</span>
                    </div>
                    <div className="print:flex print:items-start print:pt-1">
                        <span className="print:text-[13px] print:font-bold print:!text-black print:w-28 uppercase">Address:</span>
                        <span className="print:text-[13px] print:!text-black print:font-bold print:flex-1">{formData.address || '-'}</span>
                    </div>
                    <div className="print:flex print:items-start print:pt-1">
                        <span className="print:text-[13px] print:font-bold print:!text-black print:w-28 uppercase">State:</span>
                        <span className="print:text-[13px] print:!text-black print:font-bold print:flex-1">{formData.state || '-'}</span>
                    </div>
                </div>
            </div>

            {/* 3-Column Layout matching Reference Image */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:grid-cols-3 print:gap-1.5 print:text-xs">
                
                {/* Column 1: Outside, ATM, Lobby */}
                <div className="space-y-6 print:space-y-1.5">
                    {renderFixedSection('Branch Outside')}
                    {renderFixedSection('ATM Inside')}
                    {renderFixedSection('Branch Lobby')}
                </div>

                {/* Column 2: Vault, Gold, Cash, BM */}
                <div className="space-y-6 print:space-y-1.5">
                    {renderFixedSection('Vault Room')}
                    {renderFixedSection('Gold Loan')}
                    {renderFixedSection('Cash Counter')}
                    {renderFixedSection('BM Cabin')}
                </div>

                {/* Column 3: Info, Server, Requirements, Installation */}
                <div className="space-y-6 print:space-y-1.5">
                    {renderFixedSection('Server Room')}
                    {renderDynamicSection('Requirements', 'req')}
                    {renderDynamicSection('New Installation', 'inst')}
                </div>
            </div>

            {/* Summary Card - Forced to Page 2 on Print */}
            <div className="mt-8 print:break-before-page print:mt-0" style={{ pageBreakBefore: 'always', breakBefore: 'page' }}>
                <div className="rounded-2xl border border-zinc-200/85 bg-zinc-50/70 p-6 shadow-card dark:border-white/10 dark:bg-[#121216] print:border-2 print:border-gray-800 print:bg-white print:p-6 print:rounded-xl">
                    <h4 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100 mb-4 uppercase tracking-wider border-b border-zinc-200 dark:border-white/10 pb-2 print:text-2xl print:text-black print:font-extrabold print:border-b-4 print:border-black print:mb-8 print:pb-4">Summary / Totals</h4>
                    <div className="space-y-6 text-sm print:text-sm">

                        {/* Existing Equipment Breakdown */}
                        <div className="print:break-inside-avoid mb-6 print:mb-8">
                            <div className="flex justify-between items-center mb-2 border-b border-zinc-200/70 dark:border-white/10 pb-2 print:mb-4 print:border-black print:border-b-[1.5px] print:pb-1.5">
                                <div className="font-semibold text-[#3E0F8D] dark:text-[#9564DD] print:text-sm print:font-bold print:text-black print:uppercase">Existing Equipment Breakdown</div>
                                <div className="font-mono text-sm font-bold text-zinc-900 dark:text-white print:text-sm print:text-black">Total: {totals.fixed} Items</div>
                            </div>
                            {Object.entries(totals.existingEqBreakdown).length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-3">
                                    {Object.entries(totals.existingEqBreakdown).map(([name, qty]) => (
                                        <div key={name} className="flex justify-between items-center bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 print:border print:border-black print:bg-white print:p-2 print:rounded">
                                            <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate pr-1 print:font-bold print:text-black print:text-[13px]" title={name}>{name}</span>
                                            <span className="font-mono font-bold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/10 px-2 py-0.5 rounded print:text-[13px] print:text-black print:bg-transparent print:p-0">{qty}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-zinc-400 italic text-xs">No existing equipment entered</div>
                            )}
                        </div>

                        {/* Requirements Breakdown */}
                        <div className="print:break-inside-avoid mb-6 print:mb-8">
                            <div className="flex justify-between items-center mb-2 border-b border-zinc-200/70 dark:border-white/10 pb-2 print:mb-4 print:border-black print:border-b-[1.5px] print:pb-1.5">
                                <div className="font-semibold text-[#3E0F8D] dark:text-[#9564DD] print:text-sm print:font-bold print:text-black print:uppercase">Requirements Breakdown</div>
                                <div className="font-mono text-sm font-bold text-zinc-900 dark:text-white print:text-sm print:text-black">Total: {totals.req} Items</div>
                            </div>
                            {Object.entries(totals.reqEqBreakdown).length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-3">
                                    {Object.entries(totals.reqEqBreakdown).map(([name, qty]) => (
                                        <div key={name} className="flex justify-between items-center bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 print:border print:border-black print:bg-white print:p-2 print:rounded">
                                            <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate pr-1 print:font-bold print:text-black print:text-[13px]" title={name}>{name}</span>
                                            <span className="font-mono font-bold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/10 px-2 py-0.5 rounded print:text-[13px] print:text-black print:bg-transparent print:p-0">{qty}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-zinc-400 italic text-xs">No requirements entered</div>
                            )}
                        </div>

                        {/* New Installation Breakdown */}
                        <div className="print:break-inside-avoid mb-6 print:mb-8">
                            <div className="flex justify-between items-center mb-2 border-b border-zinc-200/70 dark:border-white/10 pb-2 print:mb-4 print:border-black print:border-b-[1.5px] print:pb-1.5">
                                <div className="font-semibold text-[#3E0F8D] dark:text-[#9564DD] print:text-sm print:font-bold print:text-black print:uppercase">New Installation Breakdown</div>
                                <div className="font-mono text-sm font-bold text-zinc-900 dark:text-white print:text-sm print:text-black">Total: {totals.inst} Items</div>
                            </div>
                            {Object.entries(totals.instEqBreakdown).length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-3">
                                    {Object.entries(totals.instEqBreakdown).map(([name, qty]) => (
                                        <div key={name} className="flex justify-between items-center bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 print:border print:border-black print:bg-white print:p-2 print:rounded">
                                            <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate pr-1 print:font-bold print:text-black print:text-[13px]" title={name}>{name}</span>
                                            <span className="font-mono font-bold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/10 px-2 py-0.5 rounded print:text-[13px] print:text-black print:bg-transparent print:p-0">{qty}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-zinc-400 italic text-xs">No new installations entered</div>
                            )}
                        </div>

                        <div className="border-t border-zinc-200 dark:border-white/10 pt-4 flex justify-end bg-white dark:bg-zinc-900 p-4 rounded-xl border print:border-none print:pt-4 print:break-inside-avoid">
                            <div className="text-right">
                                <div className="text-[#3E0F8D] dark:text-[#9564DD] font-mono font-bold text-xs uppercase tracking-wider mb-1 print:text-lg print:text-black">Overall Grand Total Items</div>
                                <div className="font-display font-extrabold text-3xl text-zinc-950 dark:text-zinc-50 print:text-3xl print:text-black">{totals.all}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Floating Save Bar */}
            <div className="fixed bottom-0 left-0 right-0 md:left-64 bg-white/90 dark:bg-[#121216]/90 backdrop-blur-md border-t border-zinc-200/80 dark:border-white/10 p-4 flex justify-end z-40 shadow-lg print:hidden">
                <Button
                    variant="primary"
                    size="lg"
                    label={saving ? 'Saving...' : 'Save Form'}
                    icon={<Save className="w-4 h-4" />}
                    isLoading={saving}
                    isDisabled={saving}
                    onClick={handleSave}
                />
            </div>

            {/* Custom Equipment Modal */}
            <AppModal
                isOpen={showCustomModal}
                onClose={() => {
                    setShowCustomModal(false);
                    setCustomEqName('');
                }}
                title="Create Custom Equipment"
                subtitle="This will permanently add the item to the master equipment list."
                width={460}
                footer={
                    <div className="flex justify-end gap-2.5 w-full">
                        <Button
                            variant="secondary"
                            size="md"
                            label="Cancel"
                            onClick={() => {
                                setShowCustomModal(false);
                                setCustomEqName('');
                            }}
                        />
                        <Button
                            type="submit"
                            form="custom-equipment-form"
                            variant="primary"
                            size="md"
                            label={isCreatingCustom ? 'Saving...' : 'Save & Add to List'}
                            isLoading={isCreatingCustom}
                            isDisabled={isCreatingCustom || !customEqName.trim()}
                        />
                    </div>
                }
            >
                <form
                    id="custom-equipment-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleCreateCustomEq();
                    }}
                    className="space-y-4"
                >
                    <TextInput
                        label="Equipment Name"
                        size="lg"
                        width="100%"
                        value={customEqName}
                        onChange={(val) => setCustomEqName(val)}
                        placeholder="e.g., Special Siren"
                        isRequired
                    />
                </form>
            </AppModal>
        </div>
    );
};

export default SecurityFormEdit;
