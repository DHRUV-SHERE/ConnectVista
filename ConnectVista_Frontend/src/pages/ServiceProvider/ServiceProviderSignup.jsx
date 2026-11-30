"use client";
import { useState, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  Phone,
  MapPin,
  ArrowRight,
  ArrowLeft,
  Check,
  Building,
  Briefcase,
  Award,
  Home,
  IndianRupee,
  AlertCircle,
  Wrench
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import toast from "react-hot-toast";
import serviceCategoriesData from "../../data/services.json";
import AuthShell from "../../components/Common/AuthShell";
import PasswordStrength from "../../components/Common/PasswordStrength";
import Stepper from "../../components/Common/Stepper";
import { Button, Input, Textarea, fieldBase } from "../../components/ui";
import MapLocationPicker from "../../components/Common/MapLocationPicker";

export default function ServiceProviderSignup() {
  const [currentStep, setCurrentStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const { signupProvider } = useAuth();
  const [errors, setErrors] = useState({});
  
  const [formData, setFormData] = useState({
    // Step 1: Personal & Business Info
    name: "",
    businessName: "",
    email: "",
    phone: "",

    // Step 2: Professional Details
    password: "",
    description: "",
    experienceYears: "",
    startingPrice: "",
    emergencyCharge: "",
    extraChargeNote: "",

    // Step 3: Service Selection
    selectedServices: [],
    selectedSubServices: {},
    customService: "",
    hasCustomService: false,

    // Step 4: Location
    street: "",
    city: "",
    state: "",
    pinCode: "",
    latitude: null,
    longitude: null,
    languages: [],
  });

  const handleAddressSelect = (addressData) => {
    setFormData(prev => ({
      ...prev,
      street: addressData.street,
      city: addressData.city,
      state: addressData.state,
      pinCode: addressData.pinCode,
      latitude: addressData.latitude,
      longitude: addressData.longitude
    }));
    
    // Clear location errors
    setErrors(prev => ({
      ...prev,
      street: "",
      city: "",
      state: "",
      pinCode: ""
    }));
  };

  const [isLoading, setIsLoading] = useState(false);
  const [customLanguage, setCustomLanguage] = useState("");

  // Get service categories from JSON data
  const serviceCategories = useMemo(() => {
    return serviceCategoriesData?.serviceCategories || [];
  }, []);

  const languages = ["English", "Hindi", "Spanish", "French", "German", "Chinese", "Arabic"];

  const validateStep = (step) => {
    const newErrors = {};
    
    switch (step) {
      case 1:
        if (!formData.name.trim()) newErrors.name = "Name is required";
        if (!formData.businessName.trim()) newErrors.businessName = "Business name is required";
        if (!formData.email.trim()) newErrors.email = "Email is required";
        else if (!/\S+@\S+\.\S+/.test(formData.email)) newErrors.email = "Email is invalid";
        if (!formData.phone.trim()) newErrors.phone = "Phone number is required";
        else if (!/^\d{10}$/.test(formData.phone.replace(/\D/g, ''))) newErrors.phone = "Phone number must be 10 digits";
        break;
      case 2:
        if (!formData.password) newErrors.password = "Password is required";
        else if (formData.password.length < 6) newErrors.password = "Password must be at least 6 characters";
        if (!formData.experienceYears) newErrors.experienceYears = "Experience is required";
        else if (formData.experienceYears < 0) newErrors.experienceYears = "Experience cannot be negative";
        if (!formData.startingPrice) newErrors.startingPrice = "Starting price is required";
        else if (formData.startingPrice < 0) newErrors.startingPrice = "Price cannot be negative";
        break;
      case 3:
        if (formData.selectedServices.length === 0 && !formData.hasCustomService) {
          newErrors.services = "Please select at least one service category";
        }
        if (formData.hasCustomService && !formData.customService.trim()) {
          newErrors.customService = "Please describe your custom service";
        }
        break;
      case 4:
        if (!formData.street.trim()) newErrors.street = "Street address is required";
        if (!formData.city.trim()) newErrors.city = "City is required";
        if (!formData.state.trim()) newErrors.state = "State is required";
        if (!formData.pinCode.trim()) newErrors.pinCode = "PIN code is required";
        else if (!/^\d{6}$/.test(formData.pinCode)) newErrors.pinCode = "PIN code must be 6 digits";
        break;
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (currentStep < 4) {
      if (validateStep(currentStep)) {
        setCurrentStep(currentStep + 1);
      }
      return;
    }

    if (!validateStep(currentStep)) return;

    setIsLoading(true);
    
    try {
      // Prepare data for API
      const signupData = {
        email: formData.email,
        phone: formData.phone,
        password: formData.password,
        role: 'provider',
        name: formData.name,
        businessName: formData.businessName,
        description: formData.description,
        experienceYears: parseInt(formData.experienceYears) || 0,
        startingPrice: parseFloat(formData.startingPrice),
        emergencyCharge: parseFloat(formData.emergencyCharge) || 0,
        extraChargeNote: formData.extraChargeNote,
        street: formData.street,
        city: formData.city,
        state: formData.state,
        pinCode: formData.pinCode,
        latitude: formData.latitude,
        longitude: formData.longitude,
        languages: formData.languages,
        selectedServices: formData.selectedServices,
        selectedSubServices: formData.selectedSubServices,
        customService: formData.hasCustomService ? formData.customService : null
      };

      const response = await signupProvider(signupData);
      
      if (response.success) {
        toast.success('Registration successful! Please verify your account to access dashboard.');
        navigate('/service-provider/verify');
      }
    } catch (error) {
      console.error('Signup error:', error);
      toast.error(error.message || 'Registration failed');
      
      // Handle API errors
      if (error.message.includes('already exists')) {
        setErrors({ email: error.message });
      } else if (error.message.includes('email')) {
        setErrors({ email: error.message });
      } else if (error.message.includes('phone')) {
        setErrors({ phone: error.message });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'number' ? parseFloat(value) || '' : value,
    }));
    // Clear error for this field
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleServiceToggle = (serviceId) => {
    setFormData(prev => {
      const isSelected = prev.selectedServices.includes(serviceId);
      const newSelectedServices = isSelected
        ? prev.selectedServices.filter(id => id !== serviceId)
        : [...prev.selectedServices, serviceId];
      
      // Remove sub-services if service is deselected
      const newSelectedSubServices = { ...prev.selectedSubServices };
      if (isSelected) {
        delete newSelectedSubServices[serviceId];
      }
      
      return {
        ...prev,
        selectedServices: newSelectedServices,
        selectedSubServices: newSelectedSubServices
      };
    });
    if (errors.services) setErrors(prev => ({ ...prev, services: '' }));
  };

  const handleSubServiceToggle = (serviceId, subService) => {
    setFormData(prev => {
      const currentSubServices = prev.selectedSubServices[serviceId] || [];
      const isSelected = currentSubServices.includes(subService);
      
      return {
        ...prev,
        selectedSubServices: {
          ...prev.selectedSubServices,
          [serviceId]: isSelected
            ? currentSubServices.filter(sub => sub !== subService)
            : [...currentSubServices, subService]
        }
      };
    });
  };

  const handleCustomServiceToggle = () => {
    setFormData(prev => ({
      ...prev,
      hasCustomService: !prev.hasCustomService,
      customService: !prev.hasCustomService ? prev.customService : ''
    }));
    if (errors.services) setErrors(prev => ({ ...prev, services: '' }));
    if (errors.customService) setErrors(prev => ({ ...prev, customService: '' }));
  };
  const handleLanguageToggle = (language) => {
    setFormData(prev => {
      if (prev.languages.includes(language)) {
        return {
          ...prev,
          languages: prev.languages.filter(lang => lang !== language)
        };
      } else {
        return {
          ...prev,
          languages: [...prev.languages, language]
        };
      }
    });
  };

  const addCustomLanguage = () => {
    if (customLanguage.trim() && !formData.languages.includes(customLanguage.trim())) {
      setFormData(prev => ({
        ...prev,
        languages: [...prev.languages, customLanguage.trim()]
      }));
      setCustomLanguage("");
    }
  };


  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };


  const steps = [
    { number: 1, title: "Business Info" },
    { number: 2, title: "Professional Details" },
    { number: 3, title: "Service Selection" },
    { number: 4, title: "Location" },
  ];

  const pwToggle = (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      aria-label={showPassword ? "Hide password" : "Show password"}
      aria-pressed={showPassword}
      className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer"
    >
      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  const field = (name) => ({
    id: name,
    name,
    value: formData[name],
    onChange: handleChange,
    error: errors[name] || undefined,
  });

  const chip = (active) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${
      active ? "border-brand-solid bg-brand-solid text-on-brand" : "border-line-strong bg-surface text-ink-2 hover:bg-surface-2"
    }`;

  const checkCls = "mt-0.5 size-4 shrink-0 accent-brand-solid cursor-pointer";

  const setAddr = (key, transform) => (e) => {
    const v = transform ? transform(e.target.value) : e.target.value;
    setFormData((p) => ({ ...p, [key]: v }));
    setErrors((p) => ({ ...p, [key]: "" }));
  };

  return (
    <AuthShell
      width="md"
      title="Join as a service provider"
      subtitle="Create your business profile and start receiving local bookings."
      seo={{ title: "Sign up as a provider", description: "Create a ConnectVista provider account to list your services and get booked by local customers." }}
      back={{ to: "/signup", label: "Change account type" }}
      asideTitle="Grow your business on reviews you have earned."
      asidePoints={[
        { icon: Check, text: "Verification is required before you can access the dashboard" },
        { icon: Check, text: "Admin approval typically takes 24-48 hours" },
        { icon: Check, text: "Manage bookings, invoices and payouts in one place" },
      ]}
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand hover:underline underline-offset-4">Log in</Link>
        </>
      }
    >
      <Stepper steps={steps} current={currentStep} />

      <form key={currentStep} className="rise mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
        {currentStep === 1 && (
          <>
            <Input label="Full name" required type="text" autoComplete="name" placeholder="Your full name" iconLeft={<User size={18} aria-hidden="true" />} {...field("name")} />
            <Input label="Business name" required type="text" autoComplete="organization" placeholder="Your business name" iconLeft={<Building size={18} aria-hidden="true" />} {...field("businessName")} />
            <Input label="Email address" required type="email" autoComplete="email" placeholder="business@example.com" iconLeft={<Mail size={18} aria-hidden="true" />} {...field("email")} />
            <Input label="Phone number" required type="tel" autoComplete="tel" inputMode="numeric" placeholder="10-digit mobile number" iconLeft={<Phone size={18} aria-hidden="true" />} {...field("phone")} />
          </>
        )}

        {currentStep === 2 && (
          <>
            <Input
              label="Password"
              required
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="At least 6 characters"
              iconLeft={<Lock size={18} aria-hidden="true" />}
              iconRight={pwToggle}
              {...field("password")}
            />
            <PasswordStrength value={formData.password} />
            <Textarea
              label="Business description"
              rows={3}
              maxLength={1000}
              placeholder="Describe your business and services"
              hint={`${formData.description.length}/1000 characters`}
              {...field("description")}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="Experience (years)" required type="number" min="0" max="50" inputMode="numeric" placeholder="Years" iconLeft={<Briefcase size={18} aria-hidden="true" />} {...field("experienceYears")} />
              <Input label="Starting price (INR)" required type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" iconLeft={<IndianRupee size={18} aria-hidden="true" />} {...field("startingPrice")} />
            </div>
            <Input
              label="Emergency charge (INR)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="Additional charge for emergency services"
              iconLeft={<AlertCircle size={18} aria-hidden="true" />}
              {...field("emergencyCharge")}
            />
            <Textarea label="Extra charge notes" rows={2} placeholder="Any additional charges or notes about pricing" {...field("extraChargeNote")} />
          </>
        )}

        {currentStep === 3 && (
          <>
            <fieldset aria-describedby={errors.services ? "services-err" : undefined}>
              <legend className="text-sm font-medium text-ink">
                Service categories <span className="text-danger" aria-hidden="true">*</span>
              </legend>
              <ul className={`mt-1.5 max-h-80 divide-y divide-line overflow-y-auto rounded-control border bg-surface ${errors.services ? "border-danger" : "border-line-strong"}`}>
                {serviceCategories.map((category) => {
                  const isSelected = formData.selectedServices.includes(category.id);
                  const subs = category.subServices || [];
                  return (
                    <li key={category.id}>
                      <label className="flex cursor-pointer items-start gap-3 px-3.5 py-3 hover:bg-surface-2">
                        <input type="checkbox" checked={isSelected} onChange={() => handleServiceToggle(category.id)} className={checkCls} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 font-medium text-ink">
                            <Wrench size={15} className="shrink-0 text-ink-3" aria-hidden="true" />
                            {category.name}
                          </span>
                          <span className="mt-0.5 block text-sm text-ink-3">
                            <span className="tnum">{subs.length}</span> sub-services available
                          </span>
                        </span>
                      </label>
                      {isSelected && subs.length > 0 && (
                        <div className="bg-surface-2 px-3.5 pb-3 pl-10">
                          <p className="py-2 text-xs font-medium text-ink-2">Optional sub-services</p>
                          <div className="flex flex-wrap gap-2">
                            {subs.slice(0, 8).map((sub) => {
                              const on = (formData.selectedSubServices[category.id] || []).includes(sub);
                              return (
                                <label key={sub} className={chip(on)}>
                                  <input type="checkbox" className="sr-only" checked={on} onChange={() => handleSubServiceToggle(category.id, sub)} />
                                  {on && <Check size={14} aria-hidden="true" />}
                                  {sub}
                                </label>
                              );
                            })}
                          </div>
                          {subs.length > 8 && <p className="mt-2 text-xs text-ink-3">+{subs.length - 8} more available</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {errors.services && <p id="services-err" role="alert" className="mt-1.5 text-sm text-danger">{errors.services}</p>}
            </fieldset>

            <div>
              <label className="flex cursor-pointer items-start gap-3 rounded-control border border-line-strong bg-surface p-4 hover:bg-surface-2">
                <input type="checkbox" checked={formData.hasCustomService} onChange={handleCustomServiceToggle} className={checkCls} />
                <span>
                  <span className="font-medium text-ink">Other (not listed)</span>
                  <span className="mt-0.5 block text-sm text-ink-2">Describe a custom service that is not in the list above.</span>
                </span>
              </label>
              {formData.hasCustomService && (
                <Textarea
                  wrapperClassName="mt-3"
                  id="customService"
                  label="Custom service"
                  required
                  rows={3}
                  placeholder="Describe your custom service in detail"
                  value={formData.customService}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, customService: e.target.value }));
                    if (errors.customService) setErrors((prev) => ({ ...prev, customService: "" }));
                  }}
                  error={errors.customService || undefined}
                  hint="Submitted as a pending service request for admin approval."
                />
              )}
            </div>
          </>
        )}

        {currentStep === 4 && (
          <>
            <div>
              <p className="text-sm font-medium text-ink">
                Business location <span className="text-danger" aria-hidden="true">*</span>
              </p>
              <p className="mb-3 mt-0.5 text-sm text-ink-3">Use the map picker, or enter your address manually below.</p>
              <MapLocationPicker onLocationSelect={handleAddressSelect} />
            </div>

            <div className="space-y-5">
              <h2 className="text-h3 font-semibold text-ink">Address details</h2>
              <Input label="Street address / area" required id="street" name="street" autoComplete="street-address" placeholder="Street address / Area" iconLeft={<Home size={18} aria-hidden="true" />} value={formData.street} onChange={setAddr("street")} error={errors.street || undefined} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="City" required id="city" name="city" autoComplete="address-level2" placeholder="City" iconLeft={<Building size={18} aria-hidden="true" />} value={formData.city} onChange={setAddr("city")} error={errors.city || undefined} />
                <Input label="State" required id="state" name="state" autoComplete="address-level1" placeholder="State" iconLeft={<MapPin size={18} aria-hidden="true" />} value={formData.state} onChange={setAddr("state")} error={errors.state || undefined} />
              </div>
              <Input label="PIN code" required id="pinCode" name="pinCode" inputMode="numeric" maxLength={6} autoComplete="postal-code" placeholder="6-digit PIN code" iconLeft={<Mail size={18} aria-hidden="true" />} value={formData.pinCode} onChange={setAddr("pinCode", (v) => v.replace(/\D/g, "").slice(0, 6))} error={errors.pinCode || undefined} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Latitude (optional)" id="latitude" type="number" step="any" placeholder="Latitude" value={formData.latitude || ""} onChange={(e) => setFormData((p) => ({ ...p, latitude: parseFloat(e.target.value) || null }))} />
                <Input label="Longitude (optional)" id="longitude" type="number" step="any" placeholder="Longitude" value={formData.longitude || ""} onChange={(e) => setFormData((p) => ({ ...p, longitude: parseFloat(e.target.value) || null }))} />
              </div>
            </div>

            {(formData.city || formData.street) && (
              <div className="rounded-control bg-success-soft p-4" role="status">
                <div className="flex items-start gap-3">
                  <MapPin size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold text-ink">Address summary</p>
                    <p className="mt-0.5 break-words text-ink-2">
                      {[formData.street, formData.city, formData.state].filter(Boolean).join(", ")}
                      {formData.pinCode && ` - ${formData.pinCode}`}
                    </p>
                    {formData.latitude && formData.longitude && (
                      <p className="tnum mt-1 text-xs text-ink-3">{Number(formData.latitude).toFixed(4)}, {Number(formData.longitude).toFixed(4)}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <fieldset>
              <legend className="text-sm font-medium text-ink">Languages spoken</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {[...languages, ...formData.languages.filter((l) => !languages.includes(l))].map((language) => {
                  const on = formData.languages.includes(language);
                  return (
                    <button key={language} type="button" aria-pressed={on} onClick={() => handleLanguageToggle(language)} className={chip(on)}>
                      {on && <Check size={14} aria-hidden="true" />}
                      {language}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  aria-label="Add a custom language"
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomLanguage())}
                  className={`${fieldBase} h-11 min-w-0 flex-1`}
                  placeholder="Add custom language"
                />
                <Button type="button" variant="secondary" onClick={addCustomLanguage}>Add</Button>
              </div>
            </fieldset>
          </>
        )}

        <div className="flex gap-3 pt-2">
          {currentStep > 1 && (
            <Button type="button" variant="secondary" size="lg" onClick={prevStep} iconLeft={<ArrowLeft size={18} aria-hidden="true" />} className="flex-1">
              Previous
            </Button>
          )}
          <Button
            type="submit"
            size="lg"
            loading={isLoading}
            className="flex-1"
            iconLeft={currentStep === 4 ? <Check size={18} aria-hidden="true" /> : undefined}
            iconRight={currentStep === 4 ? undefined : <ArrowRight size={18} aria-hidden="true" />}
          >
            {currentStep === 4 ? "Complete registration" : "Next"}
          </Button>
        </div>
      </form>
    </AuthShell>
  );
}
