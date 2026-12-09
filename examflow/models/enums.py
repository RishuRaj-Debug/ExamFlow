"""String constants used across models, services and the API."""


class Role:
    ADMIN = "admin"
    EXAMINER = "examiner"
    STUDENT = "student"
    ALL = (ADMIN, EXAMINER, STUDENT)
    STAFF = (ADMIN, EXAMINER)


class AccountStatus:
    PENDING = "pending"      # examiner waiting for admin approval
    ACTIVE = "active"
    SUSPENDED = "suspended"
    ALL = (PENDING, ACTIVE, SUSPENDED)


class ExamKind:
    VIVA = "viva"
    PRACTICAL = "practical"
    PROJECT_DEMO = "project_demo"
    WRITTEN = "written"
    LABELS = {
        VIVA: "Viva voce",
        PRACTICAL: "Practical",
        PROJECT_DEMO: "Project demo",
        WRITTEN: "Written assessment",
    }
    ALL = tuple(LABELS)


class ExamState:
    """What the admin controls directly."""

    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"
    ALL = (DRAFT, PUBLISHED, ARCHIVED)


class ExamPhase:
    """What the exam is doing *right now* – derived from state + time windows."""

    DRAFT = "draft"
    UPCOMING = "upcoming"        # published, slot window not open yet
    SCHEDULING = "scheduling"    # examiners are adding sessions
    AWAITING = "awaiting"        # sessions ready, booking not open yet
    BOOKING = "booking"          # students can book
    EVALUATION = "evaluation"    # booking closed, exams running / being graded
    ARCHIVED = "archived"
    ALL = (DRAFT, UPCOMING, SCHEDULING, AWAITING, BOOKING, EVALUATION, ARCHIVED)


class BookingStatus:
    CONFIRMED = "confirmed"
    COMPLETED = "completed"      # attended and graded
    ABSENT = "absent"
    CANCELLED = "cancelled"
    ALL = (CONFIRMED, COMPLETED, ABSENT, CANCELLED)
    HOLDS_SEAT = (CONFIRMED, COMPLETED, ABSENT)
