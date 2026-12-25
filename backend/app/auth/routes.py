from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.auth.hashing import MAX_BCRYPT_BYTES, hash_password, verify_password
from app.auth.jwt_handler import create_access_token
from app.database.session import get_db
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["Auth"])


class AuthRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=72)


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(req: AuthRequest, db: Session = Depends(get_db)):
    normalized_email = req.email.lower()
    if len(req.password.encode("utf-8")) > MAX_BCRYPT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be 72 bytes or fewer.",
        )

    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(email=normalized_email, password=hash_password(req.password))
    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "id": user.id,
        "email": user.email,
        "message": "User registered successfully.",
    }


@router.post("/login")
def login(req: AuthRequest, db: Session = Depends(get_db)):
    normalized_email = req.email.lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    if user is None or not verify_password(req.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token({"sub": user.email})
    return {
        "access_token": token,
        "token_type": "bearer",
        "email": user.email,
    }


@router.get("/me")
def me(current_user: dict = Depends(get_current_user)):
    return current_user
