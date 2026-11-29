"use client";
import { useState, useEffect, useRef } from "react";
import { Upload, Shield, CheckCircle, ArrowLeft, AlertCircle, Check } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";
import toast from "react-hot-toast";
import { useModal } from "../../contexts/ModalContext";
import { Badge, Button, Card, EmptyState, Skeleton } from "../../components/ui";
import { Brand } from "../../components/Common/CommonNavbar";
import ThemeToggle from "../../components/Common/ThemeToggle";
import { DocumentCard, VerificationTracker } from "../../components/ServiceProvider/VerificationParts";

const documentTypes = [
  {
    id: "business-registration",
    name: "Business Registration",
    description: "Business certificate, trade license, or GST certificate",
    required: true,
    fieldName: "businessRegistration",
    accept: ".pdf,.jpg,.jpeg,.png,.doc,.docx",
  },
  {
    id: "government-id",
    name: "Government ID",
    description: "Aadhaar Card, PAN Card, or government-issued ID",
    required: true,
    fieldName: "governmentId",
    accept: ".pdf,.jpg,.jpeg,.png",
  },
  {
    id: "address-proof",
    name: "Address Proof",
    description: "Utility bill, rental agreement, or property tax receipt",
    required: true,
    fieldName: "addressProof",
    accept: ".pdf,.jpg,.jpeg,.png",
  },
  {
    id: "tax-certificate",
    name: "Tax Certificate",
    description: "Latest tax return or tax clearance certificate",
    required: false,
    fieldName: "taxCertificate",
    accept: ".pdf,.jpg,.jpeg,.png,.doc,.docx",
  },
  {
    id: "insurance",
    name: "Insurance Certificate",
    description: "Professional liability or business insurance",
    required: false,
    fieldName: "insurance",
    accept: ".pdf,.jpg,.jpeg,.png,.doc,.docx",
  },
];

export default function ProviderVerification() {
  const { refreshProfile, profile, refreshAuth } = useAuth();
  const { confirm } = useModal();
  const navigate = useNavigate();
  const [verificationData, setVerificationData] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState(null);
  const [uploadProgress, setUploadProgress] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const hasCheckedRedirect = useRef(false);
  const hasLoadedStatus = useRef(false);

  // Fetch verification status
  const fetchVerificationStatus = async () => {
    try {
      console.log("Fetching verification status...");
      const response = await api.get("/verification/status");
      console.log("API Response:", response.data);
      
      if (response.data.success) {
        const data = response.data.data;
        setVerificationStatus(data);
        hasLoadedStatus.current = true;
        return data;
      } else {
        throw new Error(response.data.message || "Failed to fetch verification status");
      }
    } catch (error) {
      console.error("Failed to fetch verification status:", error);
      setError(error.message || "Failed to load verification status");
      
      // Create a fallback verification status
      const fallbackStatus = {
        provider: {
          isVerified: false,
          verificationStatus: "not-submitted"
        },
        verification: null
      };
      setVerificationStatus(fallbackStatus);
      hasLoadedStatus.current = true;
      return fallbackStatus;
    }
  };

  // Initial load
  useEffect(() => {
    let mounted = true;
    
    const loadData = async () => {
      if (hasLoadedStatus.current) return;
      
      try {
        await fetchVerificationStatus();
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    loadData();
    
    return () => {
      mounted = false;
    };
  }, []);

  // Check if user should be redirected (only once after loading)
  useEffect(() => {
    const checkRedirect = async () => {
      // Skip if still loading or already checked
      if (isLoading || hasCheckedRedirect.current || !hasLoadedStatus.current) return;
      
      console.log("Checking if should redirect...");
      console.log("Verification status:", verificationStatus);
      console.log("Profile:", profile);
      
      let shouldRedirect = false;
      
      // Check verification status from API
      if (verificationStatus?.provider?.verificationStatus === "approved") {
        console.log("✅ Verified via API, redirecting to dashboard");
        shouldRedirect = true;
      }
      
      // Check profile from auth context
      if (profile?.isVerified) {
        console.log("✅ Verified via profile, redirecting to dashboard");
        shouldRedirect = true;
      }
      
      if (shouldRedirect) {
        hasCheckedRedirect.current = true;
        
        // Show success message briefly, then redirect
        toast.success("Your account is already verified! Redirecting to dashboard...");
        
        setTimeout(() => {
          console.log("Redirecting to dashboard...");
          navigate("/service-provider/dashboard", { replace: true });
        }, 1500);
      } else {
        console.log("❌ Not verified, showing verification form");
        console.log("Status:", verificationStatus?.provider?.verificationStatus);
        hasCheckedRedirect.current = true;
      }
    };

    checkRedirect();
  }, [isLoading, verificationStatus, profile, navigate]);

  const handleFileChange = (fieldName, file) => {
    if (file) {
      // Check file size (5MB limit)
      if (file.size > 5 * 1024 * 1024) {
        toast.error("File size should not exceed 5MB");
        return;
      }

      // Check file type
      const validTypes = [
        "image/jpeg",
        "image/jpg",
        "image/png",
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ];
      if (!validTypes.includes(file.type)) {
        toast.error(
          "Invalid file type. Please upload JPG, PNG, PDF, DOC, or DOCX files."
        );
        return;
      }

      setVerificationData((prev) => ({
        ...prev,
        [fieldName]: file,
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Check if at least one required document is selected
    const requiredDocs = documentTypes.filter((doc) => doc.required);
    const hasRequiredDocs = requiredDocs.some(
      (doc) => verificationData[doc.fieldName]
    );

    if (!hasRequiredDocs) {
      toast.error(
        "Please upload at least one required document (Business Registration, Government ID, or Address Proof)"
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();

      // Append files to formData
      Object.entries(verificationData).forEach(([fieldName, file]) => {
        if (file) {
          formData.append(fieldName, file);
        }
      });

      const response = await api.post("/verification/upload", formData, {
        onUploadProgress: (progressEvent) => {
          const progress = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total
          );
          setUploadProgress({ overall: progress });
        },
      });

      if (response.data.success) {
        toast.success(
          "Documents uploaded successfully! Verification is under review."
        );
        setVerificationData({});
        
        // Refresh data
        await refreshProfile();
        await refreshAuth();
        
        // Fetch updated verification status
        hasLoadedStatus.current = false;
        await fetchVerificationStatus();
        
        // Redirect to dashboard (even though verification is pending)
        setTimeout(() => {
          navigate("/service-provider/dashboard", { replace: true });
        }, 2000);
      }
    } catch (error) {
      toast.error(
        error.message || "Failed to upload documents. Please try again."
      );
      console.error("Upload error:", error);
    } finally {
      setIsSubmitting(false);
      setUploadProgress({});
    }
  };

  const handleDeleteDocument = async (documentId) => {
    const confirmed = await confirm("Delete Document", "Are you sure you want to delete this document?");
    if (!confirmed) return;

    try {
      const response = await api.delete(`/verification/document/${documentId}`);
      if (response.data.success) {
        toast.success("Document deleted successfully");
        // Reset loaded status to fetch fresh data
        hasLoadedStatus.current = false;
        await fetchVerificationStatus();
      }
    } catch {
      toast.error("Failed to delete document");
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <VerifyFrame>
        <div className="space-y-6" role="status" aria-live="polite">
          <span className="sr-only">Loading verification status</span>
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-48 w-full rounded-card" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-44 w-full rounded-card" />
            <Skeleton className="h-44 w-full rounded-card" />
          </div>
        </div>
      </VerifyFrame>
    );
  }

  // Error state
  if (error && !verificationStatus) {
    return (
      <VerifyFrame>
        <EmptyState
          icon={AlertCircle}
          title="Unable to load verification status"
          description={error}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                onClick={async () => {
                  setIsLoading(true);
                  setError(null);
                  await fetchVerificationStatus();
                  setIsLoading(false);
                }}
              >
                Try again
              </Button>
              <Button variant="secondary" onClick={() => navigate("/service-provider/dashboard")}>
                Go to dashboard
              </Button>
            </div>
          }
        />
      </VerifyFrame>
    );
  }

  // If user is already approved (fallback check)
  if (verificationStatus?.provider?.verificationStatus === "approved" && !hasCheckedRedirect.current) {
    return (
      <VerifyFrame>
        <div className="mx-auto max-w-md py-12 text-center" role="status" aria-live="polite">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-success-soft text-success">
            <CheckCircle size={32} aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-display text-h2 font-bold text-ink">Verification approved</h1>
          <p className="mt-2 text-ink-2">Your account is fully verified. Taking you to the dashboard.</p>
          <Button className="mt-6" onClick={() => navigate("/service-provider/dashboard", { replace: true })}>
            Go to dashboard now
          </Button>
        </div>
      </VerifyFrame>
    );
  }

  const overall = verificationStatus?.provider?.verificationStatus || "not-submitted";
  const verification = verificationStatus?.verification;
  const serverDocs = verification?.documents || [];
  const findDoc = (id) => serverDocs.find((d) => d.documentType === id);
  const pendingCount = Object.keys(verificationData).length;
  const requiredDocs = documentTypes.filter((d) => d.required);
  const optionalDocs = documentTypes.filter((d) => !d.required);
  const requiredDone = requiredDocs.filter((d) => {
    const sd = findDoc(d.id);
    return (sd && sd.status !== "rejected") || verificationData[d.fieldName];
  }).length;

  const renderDocumentCard = (docType) => (
    <DocumentCard
      key={docType.id}
      docType={docType}
      document={findDoc(docType.id)}
      selectedFile={verificationData[docType.fieldName]}
      onSelect={(file) => handleFileChange(docType.fieldName, file)}
      onClear={() =>
        setVerificationData((prev) => {
          const next = { ...prev };
          delete next[docType.fieldName];
          return next;
        })
      }
      onDelete={handleDeleteDocument}
    />
  );

  const statusTone = { approved: "success", rejected: "danger", pending: "warning" }[overall] || "neutral";
  const statusText = { approved: "Verified", rejected: "Rejected", pending: "Under review" }[overall] || "Not submitted";

  return (
    <VerifyFrame>
      <Link to="/service-provider/dashboard" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-brand">
        <ArrowLeft size={16} aria-hidden="true" /> Back to dashboard
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-h1 font-bold text-ink">Verify your account</h1>
          <p className="mt-2 max-w-xl text-ink-2">Upload your documents so customers can trust your profile. You can use the dashboard while we review them.</p>
        </div>
        <Badge tone={statusTone} icon={<Shield size={13} aria-hidden="true" />} role="status">{statusText}</Badge>
      </div>

      {error && (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-control bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle size={18} aria-hidden="true" />
          <span className="min-w-0 flex-1">Could not load your latest status: {error}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              setError(null);
              hasLoadedStatus.current = false;
              await fetchVerificationStatus();
            }}
          >
            Retry
          </Button>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form onSubmit={handleSubmit} className="min-w-0 space-y-8" noValidate>
          <section aria-labelledby="req-docs">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="req-docs" className="text-h3 font-semibold text-ink">Required documents</h2>
              <p className="text-sm text-ink-3"><span className="tnum">{requiredDone}</span> of <span className="tnum">{requiredDocs.length}</span> provided</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">{requiredDocs.map(renderDocumentCard)}</div>
          </section>

          <section aria-labelledby="opt-docs">
            <h2 id="opt-docs" className="mb-1 text-h3 font-semibold text-ink">Optional documents</h2>
            <p className="mb-4 text-sm text-ink-2">Extra documents can help your review go faster.</p>
            <div className="grid gap-4 md:grid-cols-2">{optionalDocs.map(renderDocumentCard)}</div>
          </section>

          <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-line bg-bg px-4 py-4 sm:static sm:mx-0 sm:flex-row sm:border-0 sm:bg-transparent sm:p-0">
            {pendingCount > 0 && (
              <Button type="submit" size="lg" loading={isSubmitting} className="flex-1" iconLeft={<Upload size={18} aria-hidden="true" />}>
                {isSubmitting ? `Uploading ${uploadProgress.overall || 0}%` : `Upload ${pendingCount} document${pendingCount > 1 ? "s" : ""}`}
              </Button>
            )}
            <Button as={Link} to="/service-provider/dashboard" variant="secondary" size="lg" className="flex-1" iconLeft={<ArrowLeft size={18} aria-hidden="true" />}>
              Back to dashboard
            </Button>
          </div>
          {isSubmitting && (
            <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress.overall || 0} aria-label="Upload progress">
              <div className="h-full bg-brand-solid transition-[width] duration-300" style={{ width: `${uploadProgress.overall || 0}%` }} />
            </div>
          )}
        </form>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <h2 className="mb-5 text-h3 font-semibold text-ink">Verification status</h2>
            <VerificationTracker
              status={overall}
              submittedAt={verification?.submittedAt || verificationStatus?.provider?.submittedAt || verification?.createdAt}
              reviewedAt={verification?.reviewedAt || verificationStatus?.provider?.reviewedAt}
              rejectionReason={verification?.rejectionReason || verificationStatus?.provider?.rejectionReason}
            />
            {overall === "approved" && (
              <Button className="mt-5" fullWidth onClick={() => navigate("/service-provider/dashboard", { replace: true })}>
                Go to dashboard
              </Button>
            )}
          </Card>

          <Card tone="muted">
            <h2 className="text-h3 font-semibold text-ink">Before you upload</h2>
            <ul className="mt-3 space-y-2.5 text-sm text-ink-2">
              {[
                "Documents are clear, readable and valid",
                "Each file is under 5 MB",
                "PDF, JPG, PNG, DOC or DOCX formats",
                "Review usually takes 24-48 hours",
                "You will get email updates on your status",
                "Pending documents can be deleted and re-uploaded",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </VerifyFrame>
  );
}

function VerifyFrame({ children }) {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="flex h-16 items-center justify-between px-4 sm:px-8">
        <Brand />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-12 pt-4 sm:px-8 rise">
        {children}
      </main>
    </div>
  );
}
