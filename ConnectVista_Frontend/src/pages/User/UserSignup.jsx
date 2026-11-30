"use client";
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, Mail, Lock, User, Phone, MapPin, ArrowRight, ArrowLeft, Check } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import AuthShell from "../../components/Common/AuthShell";
import PasswordStrength from "../../components/Common/PasswordStrength";
import Stepper from "../../components/Common/Stepper";
import { Button, Input, Select, Textarea } from "../../components/ui";

export default function ServiceSeekerSignup() {
  const navigate = useNavigate();
  const { signupSeeker } = useAuth();
  const [currentStep, setCurrentStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const [formData, setFormData] = useState({
    // Step 1
    name: "",
    email: "",
    phone: "",

    // Step 2
    password: "",
    confirmPassword: "",
    gender: "",

    // Step 3
    address: "",
    city: "",
    state: "",
    pinCode: "",
  });

  const validateStep = (step) => {
    const newErrors = {};

    switch (step) {
      case 1:
        if (!formData.name.trim()) newErrors.name = "Name is required";
        if (!formData.email.trim()) newErrors.email = "Email is required";
        else if (!/\S+@\S+\.\S+/.test(formData.email))
          newErrors.email = "Email is invalid";
        if (!formData.phone.trim())
          newErrors.phone = "Phone number is required";
        else if (!/^\d{10}$/.test(formData.phone.replace(/\D/g, "")))
          newErrors.phone = "Phone number must be 10 digits";
        break;
      case 2:
        if (!formData.password) newErrors.password = "Password is required";
        else if (formData.password.length < 6)
          newErrors.password = "Password must be at least 6 characters";
        if (!formData.confirmPassword)
          newErrors.confirmPassword = "Please confirm password";
        else if (formData.password !== formData.confirmPassword)
          newErrors.confirmPassword = "Passwords do not match";
        if (!formData.gender) newErrors.gender = "Please select gender";
        break;
      case 3:
        if (!formData.address.trim()) newErrors.address = "Address is required";
        if (!formData.city.trim()) newErrors.city = "City is required";
        if (!formData.state.trim()) newErrors.state = "State is required";
        if (!formData.pinCode.trim())
          newErrors.pinCode = "PIN code is required";
        else if (!/^\d{6}$/.test(formData.pinCode))
          newErrors.pinCode = "PIN code must be 6 digits";
        break;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (currentStep < 3) {
      if (validateStep(currentStep)) {
        setCurrentStep(currentStep + 1);
      }
      return;
    }

    if (!validateStep(currentStep)) return;

    setIsLoading(true);

    try {
      const signupData = {
        email: formData.email,
        phone: formData.phone,
        password: formData.password,
        role: "seeker",
        name: formData.name,
        gender: formData.gender,
        address: formData.address, // This should be the street address text
        city: formData.city,
        state: formData.state,
        pinCode: formData.pinCode,
        profileImage: "default-avatar.png",
      };

      const response = await signupSeeker(signupData);

      if (response.success) {
        navigate("/user/home");
      }
    } catch (error) {
      console.error("Signup error:", error);
      // Handle API errors
      if (error.message.includes("already exists")) {
        setErrors({ email: error.message });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    // Clear error for this field
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const steps = [
    { number: 1, title: "Personal Info" },
    { number: 2, title: "Account Setup" },
    { number: 3, title: "Location" },
  ];

  const pwToggle = (shown, toggle, label) => (
    <button
      type="button"
      onClick={toggle}
      aria-label={shown ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={shown}
      className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer"
    >
      {shown ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  const field = (name) => ({
    id: name,
    name,
    value: formData[name],
    onChange: handleChange,
    error: errors[name] || undefined,
    required: true,
  });

  return (
    <AuthShell
      title="Join as a service seeker"
      subtitle="Create your account to discover and book trusted professionals."
      seo={{ title: "Sign up as a seeker", description: "Create a free ConnectVista account to find and book verified local service providers." }}
      back={{ to: "/signup", label: "Change account type" }}
      asideTitle="Find trusted help in your neighbourhood."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand hover:underline underline-offset-4">Log in</Link>
        </>
      }
    >
      <Stepper steps={steps} current={currentStep} />

      <form key={currentStep} className="rise mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
        {/* Step 1: Personal Information */}
        {currentStep === 1 && (
          <>
            <Input label="Full name" type="text" autoComplete="name" placeholder="Enter your full name" iconLeft={<User size={18} aria-hidden="true" />} {...field("name")} />
            <Input label="Email address" type="email" autoComplete="email" placeholder="you@example.com" iconLeft={<Mail size={18} aria-hidden="true" />} {...field("email")} />
            <Input label="Phone number" type="tel" autoComplete="tel" inputMode="numeric" placeholder="10-digit mobile number" iconLeft={<Phone size={18} aria-hidden="true" />} {...field("phone")} />
          </>
        )}

        {/* Step 2: Account Setup */}
        {currentStep === 2 && (
          <>
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="At least 6 characters"
              iconLeft={<Lock size={18} aria-hidden="true" />}
              iconRight={pwToggle(showPassword, () => setShowPassword(!showPassword), "password")}
              {...field("password")}
            />
            <PasswordStrength value={formData.password} />
            <Input
              label="Confirm password"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Repeat your password"
              iconLeft={<Lock size={18} aria-hidden="true" />}
              iconRight={pwToggle(showConfirmPassword, () => setShowConfirmPassword(!showConfirmPassword), "password confirmation")}
              {...field("confirmPassword")}
            />
            <Select label="Gender" {...field("gender")}>
              <option value="">Select gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer-not-to-say">Prefer not to say</option>
            </Select>
          </>
        )}

        {/* Step 3: Location Information */}
        {currentStep === 3 && (
          <>
            <Textarea label="Address" rows={3} placeholder="Enter your complete address" {...field("address")} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="City" type="text" autoComplete="address-level2" placeholder="City" {...field("city")} />
              <Input label="State" type="text" autoComplete="address-level1" placeholder="State" {...field("state")} />
            </div>
            <Input label="PIN code" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="6-digit PIN code" iconLeft={<MapPin size={18} aria-hidden="true" />} {...field("pinCode")} />
          </>
        )}

        {/* Navigation Buttons */}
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
            iconLeft={currentStep === 3 ? <Check size={18} aria-hidden="true" /> : undefined}
            iconRight={currentStep === 3 ? undefined : <ArrowRight size={18} aria-hidden="true" />}
          >
            {currentStep === 3 ? "Create account" : "Next"}
          </Button>
        </div>
      </form>
    </AuthShell>
  );
}
