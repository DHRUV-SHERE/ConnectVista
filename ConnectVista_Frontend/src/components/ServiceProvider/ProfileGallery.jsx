import { memo, useState } from 'react';
import { Plus, Trash2, ImageOff } from 'lucide-react';
import { Button, Modal } from '../ui';

const MAX = 10;

const Tile = memo(function Tile({ image, index, onView, onAskDelete }) {
  return (
    <li className="group relative aspect-square overflow-hidden rounded-card border border-line bg-surface-2">
      {image.url ? (
        <button
          type="button"
          onClick={() => onView(image.url)}
          aria-label={`Open image ${index + 1} in a new tab`}
          className="block size-full cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
        >
          <img src={image.url} alt={`Business image ${index + 1}`} width={400} height={400} loading="lazy" decoding="async" className="size-full object-cover" />
        </button>
      ) : (
        <div className="grid size-full place-items-center text-ink-3"><ImageOff size={28} aria-hidden="true" /></div>
      )}
      <button
        type="button"
        onClick={() => onAskDelete(index)}
        aria-label={`Delete image ${index + 1}`}
        className="absolute right-2 top-2 grid size-9 cursor-pointer place-items-center rounded-full bg-surface text-danger shadow-md hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-brand"
      >
        <Trash2 size={16} />
      </button>
    </li>
  );
});

/**
 * Portfolio gallery manager. Parent owns upload/delete logic.
 */
function ProfileGallery({ images, onUpload, onDelete, onView }) {
  const [pending, setPending] = useState(null);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {images.map((image, index) => (
          <Tile key={image.url || index} image={image} index={index} onView={onView} onAskDelete={setPending} />
        ))}
        {images.length < MAX && (
          <li>
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-line-strong p-3 text-center text-ink-2 transition-colors hover:border-brand hover:bg-brand-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand">
              <input type="file" multiple accept="image/*" onChange={onUpload} className="sr-only" aria-label="Add images" />
              <Plus size={28} aria-hidden="true" />
              <span className="text-sm font-medium">Add Image</span>
            </label>
          </li>
        )}
      </ul>
      <p className="text-sm text-ink-3">
        {images.length}/{MAX} images. Upload photos of your business, equipment, or previous work. Recommended size: 800x800px. Max 5MB per image. New images are uploaded when you save.
      </p>

      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        size="sm"
        title="Delete this image?"
        description="This removes the image from your gallery."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => { const i = pending; setPending(null); onDelete(i); }}>Delete</Button>
          </>
        }
      />
    </div>
  );
}

export default memo(ProfileGallery);
