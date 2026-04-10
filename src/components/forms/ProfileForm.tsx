"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Upload, MapPin, User, Briefcase, Image, X } from "lucide-react";
import {
  profileSubmissionSchema,
  ProfileSubmissionInput,
} from "@/lib/validations/profile";

interface ProfileData {
  displayFirstName?: string | null;
  displayLastName?: string | null;
  companyName?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  joinDate?: string | null;
  bniCategory?: string | null;
  presentingCategory?: string | null;
  productsServices?: string | null;
  businessDescription?: string | null;
  officeAddressLine1?: string | null;
  officeAddressLine2?: string | null;
  officeArea?: string | null;
  officeCity?: string | null;
  officeState?: string | null;
  officeCountry?: string | null;
  memberPhotoUrl?: string | null;
  companyLogoUrl?: string | null;
  productServiceVideo?: string | null;
  productPhotos?: string[] | null;
  dateOfBirth?: string | null;
  maritalStatus?: string | null;
  hasChildren?: boolean | null;
  childrenDetails?: string | null;
  hasParents?: boolean | null;
  parentsDetails?: string | null;
  residenceAddressLine1?: string | null;
  residenceAddressLine2?: string | null;
  residenceArea?: string | null;
  residenceCity?: string | null;
  residenceState?: string | null;
  residenceCountry?: string | null;
  member?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    company: string;
    category: string;
    joinDate: string;
  };
}

interface ChapterMember {
  id: string;
  firstName: string;
  lastName: string;
}

interface ProfileFormProps {
  profileToken: string;
  defaultValues?: ProfileData;
  members?: ChapterMember[];
  onSubmit: (data: ProfileSubmissionInput) => void;
  isLoading?: boolean;
}

function FileUpload({
  label,
  hint,
  accept,
  value,
  onChange,
  token,
  uploadType,
}: {
  label: string;
  hint: string;
  accept: string;
  value?: string | null;
  onChange: (url: string) => void;
  token: string;
  uploadType: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(value || null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = useCallback(async (file: File) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", uploadType);
      formData.append("token", token);

      const res = await fetch("/api/profile/upload", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "Upload failed");
        return;
      }
      const { fileUrl } = await res.json();
      onChange(fileUrl);
      setPreview(fileUrl);
    } catch {
      alert("Upload failed");
    } finally {
      setUploading(false);
    }
  }, [onChange, token, uploadType]);

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div
        className="border-2 border-dashed border-gray-600 rounded-lg p-6 text-center cursor-pointer hover:border-gray-400 transition-colors"
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-gray-400" />
        ) : preview ? (
          <div className="relative inline-block">
            {accept.includes("video") ? (
              <p className="text-sm text-green-400">Video uploaded</p>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={label} className="mx-auto h-20 w-20 object-cover rounded" />
            )}
          </div>
        ) : (
          <>
            <Upload className="mx-auto h-8 w-8 text-gray-400" />
            <p className="mt-2 text-sm text-blue-400">Click to upload</p>
          </>
        )}
        <p className="mt-1 text-xs text-gray-500">{hint}</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUpload(file);
        }}
      />
    </div>
  );
}

function MultiImageUpload({
  value,
  onChange,
  token,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  token: string;
}) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = useCallback(async (file: File) => {
    if (value.length >= 8) {
      alert("Maximum 8 images allowed");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", "product-photo");
      formData.append("token", token);

      const res = await fetch("/api/profile/upload", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "Upload failed");
        return;
      }
      const { fileUrl } = await res.json();
      onChange([...value, fileUrl]);
    } catch {
      alert("Upload failed");
    } finally {
      setUploading(false);
    }
  }, [onChange, token, value]);

  const removeImage = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-2">
      <Label>Photos for Products / Services</Label>
      <p className="text-xs text-gray-500">JPEG, PNG, WebP, GIF - Max 10 MB each - Up to 8 images</p>
      <div className="flex flex-wrap gap-3">
        {value.map((url, i) => (
          <div key={i} className="relative group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Product ${i + 1}`} className="h-24 w-24 object-cover rounded border border-gray-600" />
            <button
              type="button"
              onClick={() => removeImage(i)}
              className="absolute -top-2 -right-2 bg-red-500 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <X className="h-3 w-3 text-white" />
            </button>
          </div>
        ))}
        {value.length < 8 && (
          <div
            className="h-24 w-24 border-2 border-dashed border-gray-600 rounded flex flex-col items-center justify-center cursor-pointer hover:border-gray-400 transition-colors"
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
            ) : (
              <>
                <span className="text-2xl text-gray-400">+</span>
                <span className="text-xs text-gray-400">Add Image</span>
              </>
            )}
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUpload(file);
        }}
      />
    </div>
  );
}

function AddressFields({
  prefix,
  register,
}: {
  prefix: "office" | "residence";
  register: ReturnType<typeof useForm<ProfileSubmissionInput>>["register"];
}) {
  const fields = [
    { name: `${prefix}AddressLine1` as const, label: "Address Line 1", placeholder: "Flat / Floor No., Building Name" },
    { name: `${prefix}AddressLine2` as const, label: "Address Line 2", placeholder: "Landmark, Street" },
    { name: `${prefix}Area` as const, label: "Area / Locality", placeholder: "Area / Locality" },
    { name: `${prefix}City` as const, label: "City", placeholder: "City" },
    { name: `${prefix}State` as const, label: "State", placeholder: "State" },
    { name: `${prefix}Country` as const, label: "Country", placeholder: "Country" },
  ] as const;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {fields.map((field) => (
        <div key={field.name} className="space-y-2">
          <Label htmlFor={field.name}>{field.label}</Label>
          <Input
            id={field.name}
            placeholder={field.placeholder}
            {...register(field.name as keyof ProfileSubmissionInput)}
          />
        </div>
      ))}
    </div>
  );
}

export function ProfileForm({
  profileToken,
  defaultValues,
  members = [],
  onSubmit,
  isLoading = false,
}: ProfileFormProps) {
  const [productPhotos, setProductPhotos] = useState<string[]>(
    defaultValues?.productPhotos || []
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProfileSubmissionInput>({
    resolver: zodResolver(profileSubmissionSchema),
    defaultValues: {
      displayFirstName: defaultValues?.displayFirstName || defaultValues?.member?.firstName || "",
      displayLastName: defaultValues?.displayLastName || defaultValues?.member?.lastName || "",
      companyName: defaultValues?.companyName || defaultValues?.member?.company || "",
      phoneNumber: defaultValues?.phoneNumber || "",
      email: defaultValues?.email || defaultValues?.member?.email || "",
      joinDate: defaultValues?.joinDate
        ? new Date(defaultValues.joinDate).toISOString().split("T")[0]
        : "",
      bniCategory: defaultValues?.bniCategory || defaultValues?.member?.category || "",
      presentingCategory: defaultValues?.presentingCategory || "",
      productsServices: defaultValues?.productsServices || "",
      businessDescription: defaultValues?.businessDescription || "",
      officeAddressLine1: defaultValues?.officeAddressLine1 || "",
      officeAddressLine2: defaultValues?.officeAddressLine2 || "",
      officeArea: defaultValues?.officeArea || "",
      officeCity: defaultValues?.officeCity || "",
      officeState: defaultValues?.officeState || "",
      officeCountry: defaultValues?.officeCountry || "",
      memberPhotoUrl: defaultValues?.memberPhotoUrl || "",
      companyLogoUrl: defaultValues?.companyLogoUrl || "",
      productServiceVideo: defaultValues?.productServiceVideo || "",
      productPhotos: defaultValues?.productPhotos || [],
      dateOfBirth: defaultValues?.dateOfBirth
        ? new Date(defaultValues.dateOfBirth).toISOString().split("T")[0]
        : "",
      maritalStatus: (defaultValues?.maritalStatus as "Married" | "Unmarried") || undefined,
      hasChildren: defaultValues?.hasChildren ?? false,
      childrenDetails: defaultValues?.childrenDetails || "",
      hasParents: defaultValues?.hasParents ?? false,
      parentsDetails: defaultValues?.parentsDetails || "",
      residenceAddressLine1: defaultValues?.residenceAddressLine1 || "",
      residenceAddressLine2: defaultValues?.residenceAddressLine2 || "",
      residenceArea: defaultValues?.residenceArea || "",
      residenceCity: defaultValues?.residenceCity || "",
      residenceState: defaultValues?.residenceState || "",
      residenceCountry: defaultValues?.residenceCountry || "",
    },
  });

  const maritalStatus = watch("maritalStatus");
  const hasChildren = watch("hasChildren");
  const hasParents = watch("hasParents");

  const handleFormSubmit = (data: ProfileSubmissionInput) => {
    data.productPhotos = productPhotos;
    onSubmit(data);
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-6">
      {/* BNI Details Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-red-400">
            <Briefcase className="h-5 w-5" />
            BNI Details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Name as per BNI Connect (dropdown of all members) */}
          <div className="space-y-2">
            <Label>Name as per BNI Connect <span className="text-red-500">*</span></Label>
            <Select
              value={defaultValues?.member?.id || ""}
              disabled
            >
              <SelectTrigger>
                <SelectValue placeholder="Select member" />
              </SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.firstName} {m.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Member Photo */}
          <FileUpload
            label="Member's Photo"
            hint="If you want to change it in PPT then you can upload it here"
            accept="image/jpeg,image/png,image/webp,image/gif"
            value={defaultValues?.memberPhotoUrl}
            onChange={(url) => setValue("memberPhotoUrl", url)}
            token={profileToken}
            uploadType="member-photo"
          />

          {/* Display Name */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="displayFirstName">Display First Name <span className="text-red-500">*</span></Label>
              <Input id="displayFirstName" {...register("displayFirstName")} />
              {errors.displayFirstName && (
                <p className="text-sm text-red-500">{errors.displayFirstName.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="displayLastName">Display Last Name <span className="text-red-500">*</span></Label>
              <Input id="displayLastName" {...register("displayLastName")} />
              {errors.displayLastName && (
                <p className="text-sm text-red-500">{errors.displayLastName.message}</p>
              )}
            </div>
          </div>

          {/* Company & Phone */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="companyName">Company Name <span className="text-red-500">*</span></Label>
              <Input id="companyName" {...register("companyName")} />
              {errors.companyName && (
                <p className="text-sm text-red-500">{errors.companyName.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="phoneNumber">Phone Number</Label>
              <Input id="phoneNumber" {...register("phoneNumber")} />
            </div>
          </div>

          {/* Email & Join Date */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email Id</Label>
              <Input id="email" type="email" {...register("email")} />
              {errors.email && (
                <p className="text-sm text-red-500">{errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="joinDate">Join Date</Label>
              <Input id="joinDate" type="date" {...register("joinDate")} />
            </div>
          </div>

          {/* BNI Category (read-only) */}
          <div className="space-y-2">
            <Label>BNI Category</Label>
            <Input
              value={defaultValues?.bniCategory || defaultValues?.member?.category || ""}
              disabled
              className="bg-gray-800/50"
            />
          </div>

          {/* Presenting Category */}
          <div className="space-y-2">
            <Label htmlFor="presentingCategory">Presenting Category <span className="text-red-500">*</span></Label>
            <Input
              id="presentingCategory"
              placeholder="What do you want to showcase? e.g. Web Development, Ayurveda"
              {...register("presentingCategory")}
            />
            {errors.presentingCategory && (
              <p className="text-sm text-red-500">{errors.presentingCategory.message}</p>
            )}
          </div>

          {/* Products / Services */}
          <div className="space-y-2">
            <Label htmlFor="productsServices">List of Products / Services</Label>
            <textarea
              id="productsServices"
              rows={3}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="List your products and services..."
              {...register("productsServices")}
            />
          </div>

          {/* Business Description */}
          <div className="space-y-2">
            <Label htmlFor="businessDescription">Business Description (Short Bio)</Label>
            <textarea
              id="businessDescription"
              rows={3}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Tell us about your business..."
              {...register("businessDescription")}
            />
          </div>

          {/* Office Address */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-red-400" />
              Office Address
            </Label>
            <AddressFields prefix="office" register={register} />
          </div>

          {/* Company Logo */}
          <FileUpload
            label="Company Logo"
            hint="JPEG, PNG, WebP, SVG - Max 5 MB"
            accept="image/jpeg,image/png,image/webp,image/svg+xml"
            value={defaultValues?.companyLogoUrl}
            onChange={(url) => setValue("companyLogoUrl", url)}
            token={profileToken}
            uploadType="company-logo"
          />

          {/* Product/Service Video */}
          <FileUpload
            label="Video for Products / Services"
            hint="MP4, WebM, MOV - Max 100 MB"
            accept="video/mp4,video/webm,video/quicktime"
            value={defaultValues?.productServiceVideo}
            onChange={(url) => setValue("productServiceVideo", url)}
            token={profileToken}
            uploadType="product-video"
          />

          {/* Product Photos */}
          <MultiImageUpload
            value={productPhotos}
            onChange={setProductPhotos}
            token={profileToken}
          />
        </CardContent>
      </Card>

      {/* Personal Details Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-pink-400">
            <User className="h-5 w-5" />
            Personal Details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Date of Birth */}
          <div className="space-y-2 max-w-sm">
            <Label htmlFor="dateOfBirth">Date of Birth</Label>
            <Input id="dateOfBirth" type="date" {...register("dateOfBirth")} />
          </div>

          {/* Marital Status */}
          <div className="space-y-2">
            <Label>Marital Status</Label>
            <div className="flex gap-2">
              {(["Married", "Unmarried"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setValue("maritalStatus", option)}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    maritalStatus === option
                      ? "bg-gray-600 text-white"
                      : "bg-gray-800 text-gray-400 hover:bg-gray-700"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {/* Children */}
          <div className="space-y-2">
            <Label>Children</Label>
            <div className="flex gap-2">
              {[true, false].map((option) => (
                <button
                  key={String(option)}
                  type="button"
                  onClick={() => setValue("hasChildren", option)}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    hasChildren === option
                      ? option
                        ? "bg-gray-600 text-white"
                        : "bg-red-600 text-white"
                      : "bg-gray-800 text-gray-400 hover:bg-gray-700"
                  }`}
                >
                  {option ? "Yes" : "No"}
                </button>
              ))}
            </div>
            {hasChildren && (
              <div className="mt-2">
                <Input
                  placeholder="Children details..."
                  {...register("childrenDetails")}
                />
              </div>
            )}
          </div>

          {/* Parents */}
          <div className="space-y-2">
            <Label>Parents</Label>
            <div className="flex gap-2">
              {[true, false].map((option) => (
                <button
                  key={String(option)}
                  type="button"
                  onClick={() => setValue("hasParents", option)}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    hasParents === option
                      ? option
                        ? "bg-gray-600 text-white"
                        : "bg-red-600 text-white"
                      : "bg-gray-800 text-gray-400 hover:bg-gray-700"
                  }`}
                >
                  {option ? "Yes" : "No"}
                </button>
              ))}
            </div>
            {hasParents && (
              <div className="mt-2">
                <Input
                  placeholder="Parents details..."
                  {...register("parentsDetails")}
                />
              </div>
            )}
          </div>

          {/* Residence Address */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-red-400" />
              Residence Address
            </Label>
            <AddressFields prefix="residence" register={register} />
          </div>
        </CardContent>
      </Card>

      {/* Submit */}
      <div className="flex justify-center">
        <Button
          type="submit"
          disabled={isLoading}
          size="lg"
          className="w-full md:w-auto bg-red-600 hover:bg-red-700 text-white px-12"
        >
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Submit Profile
        </Button>
      </div>
    </form>
  );
}
