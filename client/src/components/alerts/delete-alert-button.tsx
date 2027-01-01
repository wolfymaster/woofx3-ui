import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useDeleteWorkflowRequest } from "@/engine/hooks/use-workflows";
import { useToast } from "@/hooks/use-toast";

interface DeleteAlertButtonProps {
  engineWorkflowId: string;
  /** What is deleted, in words, for the question and for a screen reader. */
  name: string;
  onDeleted?: () => void;
}

/** Deletes a saved alert, after asking. */
export function DeleteAlertButton({ engineWorkflowId, name, onDeleted }: DeleteAlertButtonProps) {
  const { toast } = useToast();
  const remove = useDeleteWorkflowRequest();
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const deleteIt = async () => {
    setIsDeleting(true);
    try {
      await remove(engineWorkflowId);
    } catch (error) {
      toast({
        title: "Couldn't delete this alert",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
      return;
    } finally {
      setIsDeleting(false);
      setIsAsking(false);
    }
    onDeleted?.();
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="relative z-10 text-muted-foreground"
        onClick={() => setIsAsking(true)}
        aria-label={`Delete: ${name}`}
        data-testid={`alert-delete-${engineWorkflowId}`}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this alert?</AlertDialogTitle>
            <AlertDialogDescription>{name} This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                // It stays open until the alert is gone, or the reason it isn't is known.
                event.preventDefault();
                void deleteIt();
              }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="alert-delete-confirm"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
