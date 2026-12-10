-- TASK 69: the Feedback Center ("Kritik & Saran") — ONE canonical feedback
-- model. user_id is nullable: signed-out visitors can send feedback with an
-- optional contact email; signed-in users are attributed. status carries the
-- moderation lifecycle (submission + storage is the task's goal — the review
-- surface arrives with a later directive).
CREATE TABLE feedback (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID REFERENCES users (id) ON DELETE SET NULL,
    type          TEXT NOT NULL,
    subject       TEXT NOT NULL,
    message       TEXT NOT NULL,
    contact_email TEXT,
    page_context  TEXT,
    status        TEXT NOT NULL DEFAULT 'NEW',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX feedback_created_idx ON feedback (created_at DESC);
CREATE INDEX feedback_status_idx ON feedback (status);
