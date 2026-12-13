import { z } from "zod";

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(8, "errCurrentPasswordMin"),
    newPassword: z
      .string()
      .min(12, "errNewPasswordMin")
      .max(64, "errNewPasswordMax"),
    confirmNewPassword: z
      .string()
      .min(12, "errConfirmPasswordMin")
      .max(64, "errConfirmPasswordMax"),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "errNewPasswordsMismatch",
    path: ["confirmNewPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "errNewPasswordSameAsCurrent",
    path: ["newPassword"],
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "errDisplayNameRequired")
    .max(25, "errDisplayNameLength"),
});

export type UpdateProfileFormValues = z.infer<typeof updateProfileSchema>;
