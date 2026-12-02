import React, { useState, useEffect } from 'react';
import { Plus, Upload, Receipt, IndianRupee, Clock, CheckCircle, XCircle } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { PageHeader, AppCard, StatusBadge, AppModal, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const CATEGORY_OPTIONS = [
    { value: 'Travel', label: 'Travel' },
    { value: 'Food', label: 'Food & Meals' },
    { value: 'Material', label: 'Material / Tools' },
    { value: 'Fuel', label: 'Fuel' },
    { value: 'Other', label: 'Other' },
];

const EmployeeExpenses = () => {
    const [expenses, setExpenses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [formData, setFormData] = useState({
        amount: '',
        category: 'Travel',
        description: '',
        receipt_photo: null
    });

    useEffect(() => {
        fetchExpenses();
    }, []);

    const fetchExpenses = async () => {
        try {
            const res = await api.get('/my-expenses');
            setExpenses(res.data);
        } catch (err) {
            toast.error('Failed to load expenses');
        } finally {
            setLoading(false);
        }
    };

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setFormData({ ...formData, receipt_photo: reader.result });
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!formData.amount || !formData.category) {
            toast.error("Amount and Category are required");
            return;
        }

        try {
            await api.post('/my-expenses', formData);
            toast.success("Expense submitted successfully");
            setShowModal(false);
            setFormData({ amount: '', category: 'Travel', description: '', receipt_photo: null });
            fetchExpenses();
        } catch (err) {
            toast.error("Failed to submit expense");
        }
    };

    const getStatusIcon = (status) => {
        if (status === 'APPROVED') return <CheckCircle className="w-3.5 h-3.5" />;
        if (status === 'REJECTED') return <XCircle className="w-3.5 h-3.5" />;
        return <Clock className="w-3.5 h-3.5" />;
    };

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            <PageHeader
                eyebrow="Employee Portal"
                title="My Expenses"
                subtitle="Submit field reimbursements and attach bill or receipt photos."
                icon={Receipt}
                actions={
                    <Button
                        variant="primary"
                        size="md"
                        label="Add Expense"
                        icon={<Plus className="w-4 h-4" />}
                        onClick={() => setShowModal(true)}
                    />
                }
            />

            {loading ? (
                <LoadingView label="Loading expenses..." />
            ) : expenses.length === 0 ? (
                <EmptyView
                    icon={<Receipt className="w-10 h-10 text-zinc-400" />}
                    title="No expenses submitted yet"
                    description='Click "Add Expense" to submit your first travel, fuel, or material claim.'
                    actionLabel="Add Expense"
                    onAction={() => setShowModal(true)}
                />
            ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                    {expenses.map((exp) => (
                        <AppCard key={exp.id} padding={5} className="flex flex-col">
                            <div className="flex justify-between items-start gap-3 mb-3">
                                <div>
                                    <div className="font-display font-bold text-zinc-950 dark:text-zinc-50 text-xl flex items-center">
                                        <IndianRupee className="w-4 h-4 mr-0.5 text-zinc-500" />
                                        <span className="font-mono">{parseFloat(exp.amount).toFixed(2)}</span>
                                    </div>
                                    <div className="font-mono text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-0.5">
                                        {exp.category}
                                    </div>
                                </div>
                                <StatusBadge
                                    status={exp.status}
                                    icon={getStatusIcon(exp.status)}
                                />
                            </div>
                            {exp.description && (
                                <p className="text-sm text-zinc-600 dark:text-zinc-300 mb-3 bg-zinc-50 dark:bg-white/[0.03] p-3 rounded-xl border border-zinc-200/70 dark:border-white/10">
                                    {exp.description}
                                </p>
                            )}
                            <div className="mt-auto pt-3 border-t border-zinc-200/70 dark:border-white/10 flex justify-between items-center text-xs text-zinc-500 dark:text-zinc-400">
                                <span className="font-mono">
                                    {new Date(exp.expense_date).toLocaleDateString('en-GB')}
                                </span>
                                {exp.receipt_photo && (
                                    <span className="text-[#3E0F8D] dark:text-[#9564DD] font-semibold flex items-center">
                                        <Receipt className="w-3.5 h-3.5 mr-1" /> Receipt Attached
                                    </span>
                                )}
                            </div>
                        </AppCard>
                    ))}
                </div>
            )}

            <AppModal
                isOpen={showModal}
                onClose={() => setShowModal(false)}
                title="New Expense"
                subtitle="Enter amount, category, and attach a bill receipt."
                width={480}
                footer={
                    <div className="flex justify-end gap-2.5 w-full">
                        <Button
                            variant="secondary"
                            size="md"
                            label="Cancel"
                            onClick={() => setShowModal(false)}
                        />
                        <Button
                            type="submit"
                            form="employee-expense-form"
                            variant="primary"
                            size="md"
                            label="Submit Expense"
                        />
                    </div>
                }
            >
                <form id="employee-expense-form" onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-mono uppercase tracking-wider font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                                Amount (₹)
                            </label>
                            <input
                                type="number"
                                required
                                min="1"
                                step="0.01"
                                value={formData.amount}
                                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                                placeholder="0.00"
                                className="w-full h-10 px-3 border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 rounded-lg focus:border-zinc-900 dark:focus:border-white/40 outline-none font-mono font-bold text-zinc-900 dark:text-white"
                            />
                        </div>
                        <div>
                            <Selector
                                label="Category"
                                size="lg"
                                width="100%"
                                value={formData.category}
                                onChange={(val) => setFormData({ ...formData, category: val || 'Travel' })}
                                options={CATEGORY_OPTIONS}
                            />
                        </div>
                    </div>

                    <TextArea
                        label="Description"
                        rows={2}
                        width="100%"
                        value={formData.description}
                        onChange={(val) => setFormData({ ...formData, description: val })}
                        placeholder="Where or why was this spent?"
                    />

                    <div>
                        <label className="block text-xs font-mono uppercase tracking-wider font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                            Receipt / Bill Photo
                        </label>

                        {!formData.receipt_photo ? (
                            <label className="flex flex-col items-center justify-center p-6 border border-dashed border-zinc-300 dark:border-white/20 rounded-xl bg-zinc-50/70 dark:bg-white/[0.02] hover:border-zinc-900 dark:hover:border-white/40 transition-all text-zinc-500 dark:text-zinc-400 cursor-pointer w-full">
                                <Upload className="w-8 h-8 mb-2.5" />
                                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                                    Upload File or Take Photo
                                </span>
                                <span className="text-xs text-zinc-400 mt-0.5">PNG, JPG receipts</span>
                                <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
                            </label>
                        ) : (
                            <div className="relative rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 p-2">
                                <img
                                    src={formData.receipt_photo}
                                    alt="Receipt"
                                    className="w-full max-h-48 object-contain rounded-lg"
                                />
                                <div className="absolute top-2 right-2">
                                    <IconButton
                                        variant="destructive"
                                        size="sm"
                                        label="Remove receipt photo"
                                        icon={<XCircle className="w-4 h-4" />}
                                        onClick={() => setFormData({ ...formData, receipt_photo: null })}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </form>
            </AppModal>
        </div>
    );
};

export default EmployeeExpenses;
