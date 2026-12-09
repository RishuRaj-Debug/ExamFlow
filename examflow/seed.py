"""Realistic demo data.

Every date is generated relative to *today*, so whenever you seed, there is an
exam in each phase of its life cycle (booking open, being graded, archived...).

Demo sign-ins (also available as one-click buttons on the sign-in page):

    admin@examflow.test           Admin@123
    meera.krishnan@examflow.test  Examiner@123
    aarav.sharma@examflow.test    Student@123

Every other seeded student uses Student@123 and every examiner Examiner@123.
"""
import random
from datetime import timedelta

from sqlalchemy import func, select
from werkzeug.security import generate_password_hash

from .extensions import db
from .models import (
    AccountStatus, Activity, Booking, BookingStatus, Course, Criterion, CriterionScore, Exam, ExamKind,
    ExamState, Notification, Result, Role, Slot, User,
)
from .utils.clock import now

DEMO_PASSWORDS = {Role.ADMIN: "Admin@123", Role.EXAMINER: "Examiner@123", Role.STUDENT: "Student@123"}

STUDENT_NAMES = [
    "Aarav Sharma", "Diya Patel", "Kabir Singh", "Ishita Gupta", "Vihaan Reddy", "Saanvi Joshi",
    "Arnav Kulkarni", "Myra Kapoor", "Reyansh Verma", "Anika Bose", "Advait Menon", "Tara Pillai",
    "Neel Chatterjee", "Zoya Khan",
]

FEEDBACK = {
    "high": [
        "Excellent command of the material and very clear explanations.",
        "Outstanding work – confident, precise and well structured.",
        "Impressive depth. Your reasoning under follow-up questions was spot on.",
    ],
    "mid": [
        "Solid understanding overall. Practise explaining trade-offs more explicitly.",
        "Good effort. A few gaps in edge cases, but the fundamentals are there.",
        "Well prepared. Tighten up the structure of your answers next time.",
    ],
    "low": [
        "You know the basics but need more hands-on practice. Revisit the lab exercises.",
        "Several core concepts were unclear. Please book office hours before the next assessment.",
    ],
}


def _email(name: str) -> str:
    clean = name.replace("Dr. ", "").replace("Prof. ", "").lower().split()
    return f"{clean[0]}.{clean[-1]}@examflow.test"


def seed_if_empty() -> bool:
    if db.session.scalar(select(func.count(User.id))):
        return False
    seed_demo_data()
    return True


def reset_database():
    db.drop_all()
    db.create_all()
    seed_demo_data()


def seed_demo_data():  # noqa: C901 – a long but linear script
    rng = random.Random(2026)
    midnight = now().replace(hour=0, minute=0, second=0)

    def day(offset, hour=9, minute=0):
        return midnight + timedelta(days=offset, hours=hour, minutes=minute)

    hashes = {role: generate_password_hash(pw) for role, pw in DEMO_PASSWORDS.items()}

    def person(name, role, *, email=None, status=AccountStatus.ACTIVE, joined=-60, **extra):
        user = User(full_name=name, email=email or _email(name), role=role, status=status,
                    password_hash=hashes[role], created_at=day(joined, 11), **extra)
        db.session.add(user)
        return user

    # ------------------------------------------------------------ people
    admin = person("Ritika Bansal", Role.ADMIN, email="admin@examflow.test", joined=-200,
                   department="Examination Cell", phone="+91 80 4000 1000")
    meera = person("Dr. Meera Krishnan", Role.EXAMINER, joined=-120, department="Computer Science",
                   phone="+91 98450 11223", bio="Teaches databases and web engineering.")
    arjun = person("Prof. Arjun Mehta", Role.EXAMINER, joined=-110, department="Data Science",
                   phone="+91 99001 44556", bio="Machine learning, statistics and coffee.")
    kavya = person("Dr. Kavya Rao", Role.EXAMINER, joined=-90, department="Electronics",
                   phone="+91 97311 77889")
    rohan = person("Rohan Desai", Role.EXAMINER, status=AccountStatus.PENDING, joined=-1,
                   department="Mathematics", phone="+91 90080 22113")

    students = [person(n, Role.STUDENT, joined=-rng.randint(20, 95)) for n in STUDENT_NAMES]
    students[-1].status = AccountStatus.SUSPENDED
    aarav, diya, kabir, ishita, vihaan, saanvi, arnav, myra, reyansh, anika, advait, tara, neel, _zoya = students
    ability = {s.email: rng.uniform(0.52, 0.94) for s in students}
    ability[aarav.email] = 0.84

    # ------------------------------------------------------------ courses
    def course(code, title, summary, credits, accent, active=True):
        c = Course(code=code, title=title, summary=summary, credits=credits, accent=accent,
                   is_active=active, created_at=day(-150, 10))
        db.session.add(c)
        return c

    c_db = course("CS201", "Database Systems",
                  "Relational modelling, SQL, normalisation, transactions and indexing.", 4, "#6366f1")
    c_web = course("CS220", "Web Engineering",
                   "HTTP, REST APIs, front-end frameworks, authentication and deployment.", 4, "#0ea5e9")
    c_ml = course("DS301", "Machine Learning Foundations",
                  "Supervised learning, model evaluation, feature engineering and ethics.", 4, "#f59e0b")
    c_dig = course("EC210", "Digital Electronics",
                   "Logic gates, combinational and sequential circuits, FPGAs.", 3, "#10b981")
    c_stats = course("MA204", "Probability & Statistics",
                     "Random variables, distributions, estimation and hypothesis testing.", 3, "#ec4899")
    course("HS110", "Technical Communication",
           "Writing, presenting and reviewing technical work.", 2, "#94a3b8", active=False)

    # ------------------------------------------------------------ exams
    def exam(course_, examiner, title, kind, duration, total, windows, state=ExamState.PUBLISHED,
             instructions=None, rubric=()):
        so, sc, bo, bc = windows
        e = Exam(course=course_, examiner=examiner, title=title, kind=kind, duration_minutes=duration,
                 total_marks=total, pass_percentage=40, instructions=instructions, state=state,
                 slot_opens_at=day(so, 9), slot_closes_at=day(sc, 18),
                 booking_opens_at=day(bo, 9), booking_closes_at=day(bc, 18),
                 created_at=day(so - 3, 15))
        for position, (crit_title, max_score, weight, guidance) in enumerate(rubric):
            e.criteria.append(Criterion(title=crit_title, max_score=max_score, weight=weight,
                                        guidance=guidance, position=position))
        db.session.add(e)
        return e

    e_db_viva = exam(
        c_db, meera, "Database Systems — Viva Voce", ExamKind.VIVA, 20, 50, (-12, -4, -3, 10),
        instructions="Bring your project ER diagram. Expect questions on SQL joins, normal forms "
                     "and transaction isolation. Arrive 10 minutes early.",
        rubric=[("Conceptual clarity", 20, 0.4, "Explains keys, constraints and normal forms precisely."),
                ("SQL fluency", 15, 0.3, "Writes correct joins, aggregates and sub-queries on the spot."),
                ("Normalisation reasoning", 10, 0.2, "Identifies anomalies and justifies decompositions."),
                ("Communication", 5, 0.1, "Clear, structured and confident answers.")])
    e_ml_demo = exam(
        c_ml, arjun, "ML Foundations — Project Demo", ExamKind.PROJECT_DEMO, 30, 100, (-8, -2, -1, 14),
        instructions="Demo your end-to-end project in 15 minutes, followed by 15 minutes of questions. "
                     "Have your notebook and evaluation report ready.",
        rubric=[("Problem framing", 20, 0.2, "Clear objective, data understanding and baselines."),
                ("Model & methodology", 30, 0.3, "Sound feature engineering and model choice."),
                ("Evaluation & metrics", 30, 0.3, "Appropriate metrics, validation strategy and error analysis."),
                ("Presentation", 20, 0.2, "Concise storytelling and handling of questions.")])
    e_web_lab = exam(
        c_web, meera, "Web Engineering — Practical Lab", ExamKind.PRACTICAL, 90, 100, (-30, -22, -21, -6),
        instructions="Build a small REST API and a page that consumes it. Internet access is allowed "
                     "for documentation only.",
        rubric=[("API design", 30, 0.3, "Resource naming, status codes and validation."),
                ("Front-end implementation", 30, 0.3, "Working UI that calls the API and handles errors."),
                ("Data persistence", 25, 0.25, "Correct schema and queries."),
                ("Code quality", 15, 0.15, "Readable, organised and commented where useful.")])
    e_dig = exam(
        c_dig, kavya, "Digital Electronics — Lab Practical", ExamKind.PRACTICAL, 60, 60, (-2, 6, 7, 18),
        instructions="Design and test a sequential circuit on the breadboard kits provided.",
        rubric=[("Circuit design", 25, 0.4, None), ("Implementation", 20, 0.35, None),
                ("Viva", 15, 0.25, None)])
    exam(c_stats, arjun, "Probability & Statistics — Written Assessment", ExamKind.WRITTEN, 120, 100,
         (9, 16, 17, 28), instructions="Closed book. A formula sheet will be provided.")
    exam(c_db, None, "Database Systems — End-term Practical", ExamKind.PRACTICAL, 120, 100,
         (20, 27, 28, 40), state=ExamState.DRAFT)
    e_web_mid = exam(
        c_web, meera, "Web Engineering — Mid-term Viva", ExamKind.VIVA, 15, 40, (-75, -62, -60, -48),
        state=ExamState.ARCHIVED,
        rubric=[("Core concepts", 20, 0.5, None), ("Practical reasoning", 20, 0.5, None)])
    e_ml_viva = exam(
        c_ml, arjun, "ML Foundations — Concept Viva", ExamKind.VIVA, 15, 50, (-45, -36, -35, -21),
        rubric=[("Theory", 25, 0.5, "Bias-variance, regularisation, evaluation."),
                ("Mathematical intuition", 25, 0.5, "Gradients, probability and linear algebra.")])

    # ------------------------------------------------------------ sessions
    def session(exam_, offset, hour, minute, minutes, capacity, location):
        start = day(offset, hour, minute)
        s = Slot(exam=exam_, examiner=exam_.examiner, starts_at=start,
                 ends_at=start + timedelta(minutes=minutes), capacity=capacity, location=location,
                 created_at=exam_.slot_opens_at + timedelta(hours=rng.randint(2, 30)))
        db.session.add(s)
        return s

    room = "Room 204 · CS Block"
    db1 = session(e_db_viva, 1, 10, 0, 120, 6, room)
    db2 = session(e_db_viva, 2, 14, 0, 120, 6, room)
    db3 = session(e_db_viva, 3, 10, 0, 120, 6, room)
    db4 = session(e_db_viva, 5, 11, 0, 120, 6, room)
    ml1 = session(e_ml_demo, 6, 10, 0, 180, 6, "Innovation Lab")
    ml2 = session(e_ml_demo, 7, 14, 0, 180, 6, "Innovation Lab")
    session(e_ml_demo, 8, 10, 0, 180, 6, "Innovation Lab")
    lab = "Lab 3 · Main Building"
    wl1 = session(e_web_lab, -5, 9, 30, 90, 8, lab)
    wl2 = session(e_web_lab, -5, 14, 0, 90, 8, lab)
    wl3 = session(e_web_lab, -4, 9, 30, 90, 8, lab)
    session(e_dig, 9, 10, 0, 60, 10, "Electronics Lab 2")
    session(e_dig, 9, 11, 30, 60, 10, "Electronics Lab 2")
    wm1 = session(e_web_mid, -45, 10, 0, 120, 8, room)
    wm2 = session(e_web_mid, -44, 10, 0, 120, 8, room)
    mv1 = session(e_ml_viva, -19, 10, 0, 120, 8, "Room 310")
    mv2 = session(e_ml_viva, -18, 14, 0, 120, 8, "Room 310")
    db.session.flush()

    # ------------------------------------------------------------ bookings & results
    def book(student, slot, *, booked_offset, status=BookingStatus.CONFIRMED):
        made = min(day(booked_offset, rng.randint(8, 21), rng.choice((0, 15, 30, 45))), now())
        b = Booking(student=student, slot=slot, status=status, created_at=made)
        db.session.add(b)
        return b

    def grade(booking, published_at=None):
        exam_ = booking.slot.exam
        skill = ability[booking.student.email]
        result = Result(booking=booking, graded_by=exam_.examiner, total_score=0,
                        published_at=published_at, created_at=booking.slot.ends_at + timedelta(hours=3),
                        updated_at=booking.slot.ends_at + timedelta(hours=3))
        blended = 0.0
        for crit in exam_.criteria:
            raw = (skill + rng.gauss(0, 0.07)) * crit.max_score
            score = min(max(round(raw * 2) / 2, 0), crit.max_score)
            result.scores.append(CriterionScore(criterion=crit, score=score))
            blended += score / crit.max_score * crit.weight
        result.total_score = round(blended / exam_.weight_total * exam_.total_marks, 2)
        pct = result.total_score / exam_.total_marks * 100
        band = "high" if pct >= 80 else "mid" if pct >= 55 else "low"
        result.feedback = rng.choice(FEEDBACK[band])
        booking.status = BookingStatus.COMPLETED
        db.session.add(result)
        return result

    # Upcoming viva – Aarav already booked
    for s, slot in [(diya, db1), (kabir, db1), (ishita, db1), (aarav, db2), (vihaan, db2), (saanvi, db2),
                    (arnav, db3), (myra, db3), (reyansh, db4)]:
        book(s, slot, booked_offset=rng.randint(-3, 0))
    cancelled = book(anika, db1, booked_offset=-2)
    cancelled.status = BookingStatus.CANCELLED
    cancelled.cancelled_at = day(-1, 12)
    cancelled.cancel_reason = "Clashes with a lab session"

    # Project demo – open for booking, Aarav hasn't booked yet
    for s, slot in [(diya, ml1), (kabir, ml1), (vihaan, ml2), (tara, ml2), (neel, ml1)]:
        book(s, slot, booked_offset=rng.randint(-1, 0))

    # Practical lab – finished; some graded, some waiting
    lab_people = [aarav, diya, kabir, ishita, vihaan, saanvi, arnav, myra, reyansh, anika, advait, tara, neel]
    lab_slots = [wl1, wl2, wl3]
    lab_bookings = {}
    for index, s in enumerate(lab_people):
        lab_bookings[s.email] = book(s, lab_slots[index % 3], booked_offset=rng.randint(-20, -7))
    for s in [aarav, diya, kabir, ishita, vihaan, saanvi, arnav, myra]:
        grade(lab_bookings[s.email], published_at=day(-2, 16, 5))
    for s in [reyansh, anika]:
        grade(lab_bookings[s.email])
    lab_bookings[neel.email].status = BookingStatus.ABSENT
    # advait and tara stay "confirmed" with no result → the grading queue

    # Archived mid-term and finished concept viva – all published
    for index, s in enumerate([aarav, diya, kabir, ishita, vihaan, saanvi, arnav, myra]):
        grade(book(s, (wm1, wm2)[index % 2], booked_offset=rng.randint(-58, -49)), published_at=day(-42, 17))
    for index, s in enumerate([aarav, diya, kabir, ishita, vihaan, saanvi, arnav, myra, reyansh, anika]):
        grade(book(s, (mv1, mv2)[index % 2], booked_offset=rng.randint(-34, -22)), published_at=day(-15, 18))

    # ------------------------------------------------------------ notifications
    def note(user, title, message, offset, hour, *, link=None, tone="info", read=False):
        db.session.add(Notification(user=user, title=title, message=message, link=link, tone=tone,
                                    is_read=read, created_at=day(offset, hour)))

    note(aarav, "Result published", "ML Foundations — Concept Viva: your result is available.", -15, 18,
         link="/student/results", tone="success", read=True)
    note(aarav, "Result published", "Web Engineering — Practical Lab: your result is available.", -2, 16,
         link="/student/results", tone="success")
    note(aarav, "Booking confirmed", "Database Systems — Viva Voce is booked. See you there!", -2, 10,
         link="/student/bookings", tone="success")
    note(aarav, "Booking is open", "ML Foundations — Project Demo is now open for booking.", -1, 9,
         link="/student/exams", tone="info")
    note(meera, "New exam assigned", "You're the examiner for Database Systems — Viva Voce.", -15, 10,
         link="/examiner/exams", read=True)
    note(meera, "Grades pending", "2 students from the Web Engineering practical still need grades.", -3, 9,
         link="/examiner/grading", tone="warning")
    note(admin, "Examiner awaiting approval", "Rohan Desai (Mathematics) applied for an examiner account.",
         -1, 11, link="/admin/users?status=pending", tone="warning")
    note(admin, "Results published", "Dr. Meera Krishnan published 8 results for Web Engineering.", -2, 16,
         link="/admin/exams", tone="success")

    # ------------------------------------------------------------ activity feed
    db.session.flush()  # assigns booking reference codes

    def log(actor, verb, summary, offset, hour):
        stamp = min(day(offset, hour), now())
        db.session.add(Activity(actor=actor, verb=verb, summary=summary, created_at=stamp))

    log(admin, "exam.created", "Ritika Bansal created Database Systems — Viva Voce", -15, 10)
    log(meera, "slot.batch", "Dr. Meera Krishnan generated 4 sessions for Database Systems — Viva Voce", -10, 15)
    log(arjun, "slot.batch", "Prof. Arjun Mehta generated 3 sessions for ML Foundations — Project Demo", -6, 12)
    log(meera, "result.published", "Dr. Meera Krishnan published 8 results for Web Engineering — Practical Lab", -2, 16)
    log(kavya, "slot.created", "Dr. Kavya Rao added 2 sessions for Digital Electronics — Lab Practical", -1, 14)
    log(rohan, "user.applied", "Rohan Desai applied to become an examiner", -1, 11)
    log(anika, "booking.cancelled", f"Anika Bose cancelled {cancelled.reference}", -1, 12)
    log(aarav, "booking.created", "Aarav Sharma booked Database Systems — Viva Voce", -2, 10)
    log(diya, "booking.created", "Diya Patel booked ML Foundations — Project Demo", 0, 8)

    db.session.commit()
