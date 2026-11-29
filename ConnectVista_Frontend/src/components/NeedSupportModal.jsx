import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Modal, Button, Input, Textarea, Select } from './ui';
import toast from 'react-hot-toast';
import { supportService } from '../services/supportService';

const NeedSupportModal = ({ isOpen, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'other',
    priority: 'medium',
    attachments: []
  });

  const categories = [
    { value: 'technical', label: 'Technical Issue' },
    { value: 'billing', label: 'Billing & Payment' },
    { value: 'account', label: 'Account' },
    { value: 'booking', label: 'Booking Issue' },
    { value: 'verification', label: 'Verification' },
    { value: 'other', label: 'Other' }
  ];

  const priorities = [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
    { value: 'urgent', label: 'Urgent' }
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.title.trim() || !formData.description.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (formData.description.length < 10) {
      toast.error('Description must be at least 10 characters');
      return;
    }

    setLoading(true);

    try {
      const response = await supportService.createSupportRequest({
        title: formData.title,
        description: formData.description,
        category: formData.category,
        priority: formData.priority,
        attachments: formData.attachments
      });

      if (response.success) {
        toast.success(response.message);
        setFormData({
          title: '',
          description: '',
          category: 'other',
          priority: 'medium',
          attachments: []
        });
        onClose();
        if (onSuccess) {
          onSuccess();
        }
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to create support request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={!!isOpen}
      onClose={onClose}
      size="lg"
      title="Request Support"
      description="Let us know how we can help you"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="support-request-form" loading={loading} iconLeft={<Plus size={18} />}>
            {loading ? 'Submitting...' : 'Submit Request'}
          </Button>
        </>
      }
    >
      <form id="support-request-form" onSubmit={handleSubmit} className="space-y-5 pt-1">
        <Input
          label="Subject"
          required
          placeholder="What do you need help with?"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
        />
        <Textarea
          label="Description"
          required
          rows={5}
          maxLength={5000}
          placeholder="Please describe your issue in detail..."
          hint={`${formData.description.length} / 5000 characters`}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select label="Category" value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })}>
            {categories.map((cat) => (
              <option key={cat.value} value={cat.value}>{cat.label}</option>
            ))}
          </Select>
          <Select label="Priority" value={formData.priority} onChange={(e) => setFormData({ ...formData, priority: e.target.value })}>
            {priorities.map((pri) => (
              <option key={pri.value} value={pri.value}>{pri.label}</option>
            ))}
          </Select>
        </div>
        <p className="rounded-control bg-brand-soft p-3 text-sm text-brand-ink">
          <strong>Tip:</strong> Provide as much detail as possible to help our team resolve your issue faster.
        </p>
      </form>
    </Modal>
  );
};

export default NeedSupportModal;
