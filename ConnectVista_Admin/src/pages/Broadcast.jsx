import { useState } from 'react';
import toast from 'react-hot-toast';
import { Megaphone } from 'lucide-react';
import { Button, Card, Input, PageHeader, Select, Textarea } from '../components/ui';
import ConfirmDialog from '../components/ConfirmDialog';
import { getErrorMessage, sendBroadcast } from '../services/api';

const AUDIENCES = { all: 'all customers and providers', seekers: 'all customers', providers: 'all providers' };

export default function Broadcast() {
  const [form, setForm] = useState({ audience: 'all', title: '', message: '', actionUrl: '' });
  const [errors, setErrors] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: undefined })); };

  const review = (e) => {
    e.preventDefault();
    const next = {};
    if (form.title.trim().length < 3) next.title = 'Enter a title (at least 3 characters)';
    if (form.message.trim().length < 3) next.message = 'Enter a message (at least 3 characters)';
    if (form.actionUrl && !form.actionUrl.startsWith('/')) next.actionUrl = 'Use an in-app path such as /user/services';
    setErrors(next);
    if (!Object.keys(next).length) setConfirming(true);
  };

  const send = async () => {
    setSending(true);
    try {
      const res = await sendBroadcast({ ...form, title: form.title.trim(), message: form.message.trim() });
      toast.success(res.data?.message || 'Announcement sent');
      setForm({ audience: form.audience, title: '', message: '', actionUrl: '' });
      setConfirming(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <PageHeader title="Announcements" description="Send an in-app notification to your users. It cannot be recalled." />
      <Card className="max-w-2xl">
        <form onSubmit={review} noValidate className="space-y-4">
          <Select label="Send to" value={form.audience} onChange={set('audience')}>
            <option value="all">Everyone</option>
            <option value="seekers">Customers</option>
            <option value="providers">Providers</option>
          </Select>
          <Input label="Title" maxLength={100} value={form.title} onChange={set('title')} error={errors.title} />
          <Textarea label="Message" rows={4} maxLength={500} value={form.message} onChange={set('message')} error={errors.message} />
          <Input label="Link (optional)" placeholder="/user/services" hint="Where the notification opens inside the app." value={form.actionUrl} onChange={set('actionUrl')} error={errors.actionUrl} />
          <Button type="submit" iconLeft={<Megaphone size={16} />}>Review and send</Button>
        </form>
      </Card>
      <ConfirmDialog
        open={confirming}
        onClose={() => !sending && setConfirming(false)}
        title="Send this announcement?"
        description={`It will be delivered to ${AUDIENCES[form.audience]} right away.`}
        confirmLabel="Send"
        onConfirm={send}
      />
    </div>
  );
}
