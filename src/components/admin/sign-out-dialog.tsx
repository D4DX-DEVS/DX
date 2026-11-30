"use client";

import { useFormStatus } from "react-dom";
import { Loader2, LogOut } from "@/components/icons";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth/actions";

function ConfirmButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LogOut className="size-4" aria-hidden="true" />}
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}

function CancelButton() {
  const { pending } = useFormStatus();
  return <AlertDialogCancel disabled={pending}>Stay signed in</AlertDialogCancel>;
}

interface SignOutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Asks before signing out, so a stray click in the account menu does not throw away unsaved work. */
export function SignOutDialog({ open, onOpenChange }: SignOutDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <form action={logout} className="contents">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <LogOut aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>Sign out of the admin?</AlertDialogTitle>
            <AlertDialogDescription>
              You will need your email and password to sign back in. Changes you have not saved on this page will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <CancelButton />
            <ConfirmButton />
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
