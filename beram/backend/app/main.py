import os
from fastapi import FastAPI, Request, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .db import Base, engine
from .routes import router
from .services import DomainError

app = FastAPI(title="BERAM Delivery Management Console", version="1.0.0")

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)


def err(status, code, message, details=None):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": details}})


@app.exception_handler(DomainError)
async def domain_handler(_: Request, e: DomainError):
    return err(e.status, e.code, e.message)


@app.exception_handler(HTTPException)
async def http_handler(_: Request, e: HTTPException):
    return err(e.status_code, "http_error", str(e.detail))


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, e: RequestValidationError):
    msgs = [f"{'.'.join(str(x) for x in d['loc'][1:])}: {d['msg']}" for d in e.errors()]
    return err(422, "validation_error", "; ".join(msgs), [{"loc": d["loc"], "msg": d["msg"]} for d in e.errors()])


@app.get("/health")
def health():
    return {"status": "ok"}


app.include_router(router)

@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    if os.getenv("AUTO_SEED", "").lower() in ("1", "true", "yes"):
        from sqlalchemy import select
        from .db import SessionLocal
        from .models import User
        with SessionLocal() as db:
            if db.scalar(select(User.id).limit(1)) is None:
                from .seed import seed
                seed(db)