import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, nameProblem, type NameProblem } from "../services/appData";
import { useAppData } from "../services/appStore";

const PROBLEM_TEXT: Record<NameProblem, string> = {
  empty: "Type a name first.",
  taken: "Someone is already using that name.",
  full: "The arcade is full. Remove a player in Settings to add another.",
};

interface PlayerNameFormProps {
  initialName?: string;
  /** When renaming, the player being renamed, so their own name is not "taken". */
  editingId?: string;
  submitLabel: string;
  onSubmit: (name: string) => void;
  onCancel?: () => void;
}

/** A name box with its checks, used for the first player, new players and renaming. */
export function PlayerNameForm({ initialName = "", editingId, submitLabel, onSubmit, onCancel }: PlayerNameFormProps) {
  const data = useAppData();
  const [name, setName] = useState(initialName);
  const [showProblem, setShowProblem] = useState(false);
  const problem = nameProblem(data, name, editingId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem !== null) {
      setShowProblem(true);
      return;
    }
    onSubmit(name);
  };

  return (
    <form className="name-form" onSubmit={submit}>
      <input
        className="text-input"
        type="text"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        placeholder="Name"
        aria-label="Player name"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setName(event.target.value);
          setShowProblem(false);
        }}
      />
      {showProblem && problem !== null && (
        <p className="name-form__problem" role="alert">
          {PROBLEM_TEXT[problem]}
        </p>
      )}
      <div className="name-form__actions">
        {onCancel && (
          <button type="button" className="button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="button button--primary">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
