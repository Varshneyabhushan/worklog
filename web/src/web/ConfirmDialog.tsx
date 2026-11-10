import { useEffect, useRef } from "react";

export interface ConfirmRequest {
   question: string;
   confirm: string;
   keep: string;
   onAnswer: (confirmed: boolean) => void;
}

export function ConfirmDialog({ request }: { request: ConfirmRequest | null }) {
   const dialog = useRef<HTMLDialogElement>(null);

   useEffect(() => {
      if (request) dialog.current?.showModal();
      else dialog.current?.close();
   }, [request]);

   return (
      <dialog ref={dialog} className="prompt" onClose={() => request?.onAnswer(false)}>
         {request && (
            <form
               method="dialog"
               onSubmit={(event) => {
                  event.preventDefault();
                  request.onAnswer(true);
               }}
            >
               <p>{request.question}</p>
               <div className="row end">
                  <button type="button" onClick={() => request.onAnswer(false)}>
                     {request.keep}
                  </button>
                  <button type="submit" className="primary">
                     {request.confirm}
                  </button>
               </div>
            </form>
         )}
      </dialog>
   );
}
