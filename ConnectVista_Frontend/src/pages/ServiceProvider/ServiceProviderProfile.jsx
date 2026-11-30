import { useState, useEffect, useCallback, useMemo } from "react";
import { Save, Wrench, Check, AlertCircle, RefreshCw, Building2, MapPin, Images, Clock, IndianRupee } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { Link } from "react-router-dom";
import profileService from "../../services/profileService";
import { serviceAPI } from "../../services/serviceAPI";
import toast from "react-hot-toast";
import SubscriptionBadge from "../../components/SubscriptionBadge";
import GoogleAddressSearch from "../../components/Common/GoogleAddressSearch";
import ProfileCompleteness from "../../components/ServiceProvider/ProfileCompleteness";
import ProfileGallery from "../../components/ServiceProvider/ProfileGallery";
import ProfileHoursEditor from "../../components/ServiceProvider/ProfileHoursEditor";
import TimeOffEditor from "../../components/ServiceProvider/TimeOffEditor";
import { Button, Input, Textarea, Card, Badge, Tabs, PageHeader, Skeleton, EmptyState, Field } from "../../components/ui";

const DEFAULT_SCHEDULE = {
  responseTime: "within-2-hours",
  serviceAreaRadius: 10,
  weeklySchedule: {
    monday: { isAvailable: true, startTime: "09:00", endTime: "18:00" },
    tuesday: { isAvailable: true, startTime: "09:00", endTime: "18:00" },
    wednesday: { isAvailable: true, startTime: "09:00", endTime: "18:00" },
    thursday: { isAvailable: true, startTime: "09:00", endTime: "18:00" },
    friday: { isAvailable: true, startTime: "09:00", endTime: "18:00" },
    saturday: { isAvailable: false, startTime: "10:00", endTime: "16:00" },
    sunday: { isAvailable: false, startTime: "10:00", endTime: "14:00" },
  },
  isAvailable: true,
};

const TABS = [
  { id: "basics", label: "Business", icon: <Building2 size={16} aria-hidden="true" /> },
  { id: "location", label: "Location", icon: <MapPin size={16} aria-hidden="true" /> },
  { id: "services", label: "Services", icon: <Wrench size={16} aria-hidden="true" /> },
  { id: "gallery", label: "Gallery", icon: <Images size={16} aria-hidden="true" /> },
  { id: "hours", label: "Hours", icon: <Clock size={16} aria-hidden="true" /> },
  { id: "pricing", label: "Pricing", icon: <IndianRupee size={16} aria-hidden="true" /> },
];

const ProfileSkeleton = () => (
  <div aria-busy="true" className="space-y-6">
    <Card>
      <Skeleton className="h-6 w-48" />
      <Skeleton className="mt-4 h-2 w-full" />
    </Card>
    <Skeleton className="h-11 w-full max-w-2xl" />
    <Card>
      <div className="space-y-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    </Card>
  </div>
);

const ServiceProviderProfile = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("basics");
  const [formData, setFormData] = useState({
    businessName: "",
    description: "",
    businessAddress: { street: "", city: "", state: "", pinCode: "" },
    latitude: null,
    longitude: null,
    experienceYears: 0,
    languages: [],
    startingPrice: 0,
    emergencyCharge: 0,
    extraChargeNote: "",
    services: [],
    schedule: DEFAULT_SCHEDULE,
  });

  const [services, setServices] = useState(null);
  const [businessImages, setBusinessImages] = useState([]);
  const [newImages, setNewImages] = useState([]);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const [profileResponse, serviceResponse] = await Promise.all([
        profileService.getProviderProfile(),
        serviceAPI.getProviderService(),
      ]);

      if (profileResponse.success && profileResponse.data) {
        const { provider, schedule } = profileResponse.data;

        setFormData({
          businessName: provider.businessName || "",
          description: provider.description || "",
          businessAddress: provider.businessAddress || { street: "", city: "", state: "", pinCode: "" },
          latitude: provider.latitude ?? null,
          longitude: provider.longitude ?? null,
          experienceYears: provider.experienceYears || 0,
          languages: provider.languages || [],
          startingPrice: provider.startingPrice || 0,
          emergencyCharge: provider.emergencyCharge || 0,
          extraChargeNote: provider.extraChargeNote || "",
          services: [],
          schedule: schedule || DEFAULT_SCHEDULE,
        });

        if (provider.businessImages) {
          setBusinessImages(provider.businessImages);
        }
      }

      if (serviceResponse.success && serviceResponse.data) {
        setServices(serviceResponse.data);
      }
    } catch (error) {
      console.error("Failed to load profile:", error);
      toast.error("Failed to load profile data");
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleInputChange = useCallback((field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleAddressSelect = useCallback((addressData) => {
    setFormData((prev) => ({
      ...prev,
      businessAddress: {
        street: addressData.street,
        city: addressData.city,
        state: addressData.state,
        pinCode: addressData.pinCode,
      },
      latitude: addressData.latitude,
      longitude: addressData.longitude,
    }));
  }, []);

  const handleScheduleChange = useCallback((day, field, value) => {
    setFormData((prev) => ({
      ...prev,
      schedule: {
        ...prev.schedule,
        weeklySchedule: {
          ...prev.schedule.weeklySchedule,
          [day]: { ...prev.schedule.weeklySchedule[day], [field]: value },
        },
      },
    }));
  }, []);

  const handleScheduleField = useCallback((field, value) => {
    setFormData((prev) => ({ ...prev, schedule: { ...prev.schedule, [field]: value } }));
  }, []);

  const handleCopyToAll = useCallback((sourceDay) => {
    setFormData((prev) => {
      const week = prev.schedule.weeklySchedule;
      const src = week[sourceDay];
      const next = {};
      Object.keys(week).forEach((d) => {
        next[d] = week[d]?.isAvailable ? { ...week[d], startTime: src.startTime, endTime: src.endTime } : week[d];
      });
      return { ...prev, schedule: { ...prev.schedule, weeklySchedule: next } };
    });
    toast.success("Hours copied to all open days");
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      const updateData = { ...formData, services: [] };
      const response = await profileService.updateProviderProfile(updateData);

      if (response.success) {
        if (newImages.length > 0) {
          await profileService.uploadBusinessImages(newImages);
          setNewImages([]);
        }
        const saved = response.data?.provider;
        if (saved && (saved.latitude !== undefined || saved.longitude !== undefined)) {
          setFormData((prev) => ({ ...prev, latitude: saved.latitude ?? null, longitude: saved.longitude ?? null }));
        }
        toast.success("Profile updated successfully!");
      }
    } catch (error) {
      console.error("Failed to save profile:", error);
      toast.error(error.message || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = useCallback(
    (e) => {
      const files = Array.from(e.target.files);
      if (businessImages.length + files.length > 10) {
        toast.error("Maximum 10 images allowed");
        return;
      }
      const newImageFiles = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
      setNewImages((prev) => [...prev, ...files]);
      setBusinessImages((prev) => [...prev, ...newImageFiles]);
      e.target.value = "";
    },
    [businessImages.length]
  );

  const handleImageDelete = async (index) => {
    try {
      if (index >= businessImages.length - newImages.length) {
        setBusinessImages((prev) => prev.filter((_, i) => i !== index));
        setNewImages((prev) => {
          const copy = [...prev];
          copy.splice(index - (businessImages.length - newImages.length), 1);
          return copy;
        });
      } else {
        await profileService.deleteBusinessImage(index);
        setBusinessImages((prev) => prev.filter((_, i) => i !== index));
        toast.success("Image deleted successfully");
      }
    } catch (error) {
      console.error("Failed to delete image:", error);
      toast.error("Failed to delete image");
    }
  };

  const handleImageClick = useCallback((url) => {
    window.open(url, "_blank", "noopener");
  }, []);

  const completeness = useMemo(() => {
    const addr = formData.businessAddress || {};
    const week = formData.schedule?.weeklySchedule || {};
    return [
      { id: "name", label: "Add your business name", done: !!formData.businessName.trim(), section: "basics" },
      { id: "desc", label: "Write a business description", done: formData.description.trim().length >= 20, section: "basics" },
      { id: "exp", label: "Add years of experience", done: formData.experienceYears > 0, section: "basics" },
      { id: "lang", label: "List languages you speak", done: formData.languages.length > 0, section: "basics" },
      { id: "addr", label: "Set your business address", done: !!(addr.street && addr.city), section: "location" },
      { id: "svc", label: "Configure your services", done: !!services?.mainService?.name, section: "services" },
      { id: "img", label: "Add a gallery photo", done: businessImages.length > 0, section: "gallery" },
      { id: "hours", label: "Set working hours", done: Object.values(week).some((d) => d?.isAvailable), section: "hours" },
      { id: "price", label: "Set a starting price", done: formData.startingPrice > 0, section: "pricing" },
    ];
  }, [formData, services, businessImages.length]);

  const saveButton = (
    <Button onClick={handleSave} loading={saving} iconLeft={<Save size={18} />}>
      {saving ? "Saving..." : "Save Changes"}
    </Button>
  );

  const addr = formData.businessAddress;

  return (
    <div>
      <PageHeader
        title="Business profile"
        description="Manage how your business appears to customers."
        actions={saveButton}
      />

      {loading ? (
        <ProfileSkeleton />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          title="Could not load your profile"
          description="Something went wrong while fetching your business profile."
          action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={loadProfile}>Retry</Button>}
        />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
            <ProfileCompleteness items={completeness} onJump={setTab} />
            <div className="lg:pt-0"><SubscriptionBadge /></div>
          </div>

          <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Profile sections" className="mb-6" />

          <Card as="section" aria-label={TABS.find((t) => t.id === tab)?.label} className="max-w-4xl">
            {tab === "basics" && (
              <div className="space-y-5">
                <Input
                  label="Business Name"
                  required
                  value={formData.businessName}
                  onChange={(e) => handleInputChange("businessName", e.target.value)}
                />
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Input label="Email" type="email" value={user?.email || ""} readOnly className="cursor-not-allowed bg-surface-2 text-ink-2" />
                  <Input label="Phone" type="tel" value={user?.phone || ""} readOnly className="cursor-not-allowed bg-surface-2 text-ink-2" />
                </div>
                <Textarea
                  label="Description"
                  rows={4}
                  value={formData.description}
                  onChange={(e) => handleInputChange("description", e.target.value)}
                  placeholder="Describe your business and services..."
                />
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Input
                    label="Years of Experience"
                    type="number"
                    min="0"
                    max="100"
                    value={formData.experienceYears}
                    onChange={(e) => handleInputChange("experienceYears", parseInt(e.target.value) || 0)}
                  />
                  <Input
                    label="Languages"
                    hint="Separate with commas"
                    placeholder="English, Hindi, Gujarati..."
                    value={formData.languages.join(", ")}
                    onChange={(e) =>
                      handleInputChange(
                        "languages",
                        e.target.value.split(",").map((l) => l.trim()).filter((l) => l)
                      )
                    }
                  />
                </div>
              </div>
            )}

            {tab === "location" && (
              <div className="space-y-5">
                <Field id="addr-search" label="Search & Update Location" required>
                  <GoogleAddressSearch
                    onAddressSelect={handleAddressSelect}
                    defaultValue={addr.street ? `${addr.street}, ${addr.city}, ${addr.state}` : ""}
                  />
                </Field>
                <dl className="grid grid-cols-2 gap-4 rounded-control bg-surface-2 p-4 sm:grid-cols-4">
                  {[
                    ["City", addr.city],
                    ["State", addr.state],
                    ["PIN Code", addr.pinCode],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-sm text-ink-3">{k}</dt>
                      <dd className="font-semibold text-ink">{v || "Not selected"}</dd>
                    </div>
                  ))}
                  <div>
                    <dt className="text-sm text-ink-3">Coordinates</dt>
                    <dd className="tnum text-sm text-brand">
                      {formData.latitude != null && formData.longitude != null
                        ? `${formData.latitude.toFixed(4)}, ${formData.longitude.toFixed(4)}`
                        : "Not set"}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {tab === "services" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-h3 font-semibold text-ink">Services Offered</h2>
                  <Button as={Link} to="/service-provider/services" size="sm" iconLeft={<Wrench size={16} />}>
                    Manage Services
                  </Button>
                </div>
                {services ? (
                  <div className="space-y-4">
                    <div className="rounded-control bg-brand-soft p-4">
                      <div className="mb-1 flex items-center gap-2 text-brand-ink">
                        <Wrench size={18} aria-hidden="true" />
                        <h3 className="font-semibold">Primary Service</h3>
                      </div>
                      <p className="font-medium text-ink">{services.mainService?.name}</p>
                    </div>

                    {services.subServices && services.subServices.length > 0 && (
                      <div className="rounded-control bg-success-soft p-4">
                        <div className="mb-3 flex items-center gap-2 text-success">
                          <Check size={18} aria-hidden="true" />
                          <h3 className="font-semibold">Specializations</h3>
                        </div>
                        <ul className="flex flex-wrap gap-2">
                          {services.subServices.map((s, i) => (
                            <li key={i}><Badge tone="success" className="bg-surface text-ink">{s.name}</Badge></li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {services.mainService?.name === "other" && services.customService && (
                      <div className="rounded-control bg-warning-soft p-4">
                        <div className="mb-2 flex flex-wrap items-center gap-2 text-warning">
                          <AlertCircle size={18} aria-hidden="true" />
                          <h3 className="font-semibold">Custom Service</h3>
                          <Badge tone="warning" className="bg-surface">
                            {services.customService.status === "pending" ? "Pending Approval" : services.customService.status}
                          </Badge>
                        </div>
                        <p className="text-ink">{services.customService.name}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <EmptyState
                    icon={Wrench}
                    title="No services configured yet"
                    description='Use "Manage Services" to add your services.'
                  />
                )}
              </div>
            )}

            {tab === "gallery" && (
              <ProfileGallery
                images={businessImages}
                onUpload={handleImageUpload}
                onDelete={handleImageDelete}
                onView={handleImageClick}
              />
            )}

            {tab === "hours" && (
              <ProfileHoursEditor
                schedule={formData.schedule}
                onDayChange={handleScheduleChange}
                onFieldChange={handleScheduleField}
                onCopyAll={handleCopyToAll}
              />
            )}

            {tab === "hours" && <TimeOffEditor />}

            {tab === "pricing" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Input
                    label="Starting Price (₹)"
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    hint="Per service"
                    value={formData.startingPrice}
                    onChange={(e) => handleInputChange("startingPrice", parseFloat(e.target.value) || 0)}
                  />
                  <Input
                    label="Emergency Service Fee (₹)"
                    type="number"
                    min="0"
                    step="0.01"
                    hint="Additional charge"
                    value={formData.emergencyCharge}
                    onChange={(e) => handleInputChange("emergencyCharge", parseFloat(e.target.value) || 0)}
                  />
                </div>
                <Textarea
                  label="Extra Charge Notes"
                  rows={2}
                  value={formData.extraChargeNote}
                  onChange={(e) => handleInputChange("extraChargeNote", e.target.value)}
                  placeholder="Additional charges for materials, travel, or special circumstances..."
                />
              </div>
            )}
          </Card>

          <div className="mt-6 flex max-w-4xl justify-end">{saveButton}</div>
        </>
      )}
    </div>
  );
};

export default ServiceProviderProfile;
