"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, ErrorNote, QueryView } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import type { FeedbackItem } from "@/types/api";
import { useFeedbackList, useFeedbackToExample } from "../api";

const withoutMarkers = (answer: string) => answer.replace(/\s*\[\d+\]/g, "");

function ToExampleDialog({ item, onClose }: { item: FeedbackItem; onClose: () => void }) {
  const save = useFeedbackToExample();
  // A bad answer starts empty, so it cannot be saved unchanged by accident.
  const [answer, setAnswer] = useState(item.rating === "up" ? withoutMarkers(item.answer) : "");
  return (
    <Dialog title="Make a training example" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ id: item.id, answer }, { onSuccess: onClose });
        }}
      >
        <p className="font-medium">{item.question}</p>
        <Field label="Correct answer" hint="It is added to your data set for review.">
          {(field) => (
            <Textarea
              {...field}
              autoFocus
              required
              rows={4}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
          )}
        </Field>
        {save.error && <ErrorNote error={save.error} />}
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending || !answer.trim()}>
            Add example
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function FeedbackScreen() {
  const feedback = useFeedbackList();
  const [chosen, setChosen] = useState<FeedbackItem | null>(null);
  return (
    <Page title="Feedback" description="What people said about answers. Turn the useful ones into training examples.">
      <QueryView query={feedback}>
        {(list) => (
          <Panel flush>
            {list.length === 0 ? (
              <Empty title="No feedback yet">Ratings given in chat are listed here.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {list.map((item) => {
                  const Icon = item.rating === "up" ? ThumbsUp : ThumbsDown;
                  return (
                    <li key={item.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                      <Icon
                        aria-label={item.rating === "up" ? "Good answer" : "Bad answer"}
                        className={`mt-1 size-4 shrink-0 ${item.rating === "up" ? "text-good" : "text-bad"}`}
                      />
                      <div className="min-w-60 flex-1">
                        <p className="font-medium">{item.question}</p>
                        <p className="mt-0.5 text-ink-soft">{withoutMarkers(item.answer)}</p>
                        {item.reason && <p className="mt-2">“{item.reason}”</p>}
                        <p className="mt-2 text-sm text-ink-soft">
                          {item.user}, {formatDateTime(item.created_at)}
                        </p>
                      </div>
                      {item.used_for_training ? (
                        <Badge tone="good">Added as an example</Badge>
                      ) : (
                        <Button variant="secondary" size="sm" onClick={() => setChosen(item)}>
                          Make an example
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        )}
      </QueryView>
      {chosen && <ToExampleDialog item={chosen} onClose={() => setChosen(null)} />}
    </Page>
  );
}
