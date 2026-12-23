'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import SafeImage from '@/components/product/SafeImage';

type MotionProduct = {
  id: string;
  name: string;
  brand: string | null;
  image: string;
};

type Props = {
  products: MotionProduct[];
};

gsap.registerPlugin(ScrollTrigger);

export default function FblMotionExperience({ products }: Props) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;

    const media = gsap.matchMedia();

    media.add(
      '(min-width: 900px) and (prefers-reduced-motion: no-preference)',
      () => {
        const scenes = gsap.utils.toArray<HTMLElement>(
          '[data-motion-scene]',
          root,
        );

        const productVisuals = gsap.utils.toArray<HTMLElement>(
          '[data-motion-product]',
          root,
        );

        if (scenes.length < 2) return;

        gsap.set(scenes, {
          autoAlpha: 0,
          y: 34,
        });

        gsap.set(scenes[0], {
          autoAlpha: 1,
          y: 0,
        });

        const canAnimateProducts =
          productVisuals.length >= scenes.length;

        if (canAnimateProducts) {
          gsap.set(productVisuals, {
            autoAlpha: 0,
            xPercent: -50,
            yPercent: -50,
            y: 64,
            scale: 0.86,
            rotation: 0,
          });

          gsap.set(productVisuals[0], {
            autoAlpha: 1,
            xPercent: -50,
            yPercent: -50,
            y: 0,
            scale: 1,
            rotation: -5,
          });
        }

        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: root,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.9,
            invalidateOnRefresh: true,
          },
        });

        for (let index = 0; index < scenes.length - 1; index += 1) {
          timeline
            .to(
              scenes[index],
              {
                autoAlpha: 0,
                y: -28,
                duration: 1,
                ease: 'none',
              },
              index,
            )
            .to(
              scenes[index + 1],
              {
                autoAlpha: 1,
                y: 0,
                duration: 1,
                ease: 'none',
              },
              index,
            );

          if (canAnimateProducts) {
            timeline
              .to(
                productVisuals[index],
                {
                  autoAlpha: 0,
                  y: -58,
                  scale: 0.82,
                  rotation: 8,
                  duration: 1,
                  ease: 'none',
                },
                index,
              )
              .to(
                productVisuals[index + 1],
                {
                  autoAlpha: 1,
                  y: 0,
                  scale: 1,
                  rotation: index % 2 === 0 ? 5 : -5,
                  duration: 1,
                  ease: 'none',
                },
                index,
              );
          }
        }

        return () => timeline.kill();
      },
    );

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="fbl-motion-experience"
      aria-label="تجربه تعاملی فاطمه بیوتی لند"
    >
      <div className="fbl-motion-experience__track">
        <div className="fbl-motion-experience__sticky">
          <div className="fbl-motion-experience__copy">
            <div className="fbl-motion-experience__eyebrow">
              <span />
              FBL / MOTION EXPERIENCE
            </div>

            <div className="fbl-motion-experience__scenes">
              <article
                className="fbl-motion-experience__scene"
                data-motion-scene
              >
                <span className="fbl-motion-experience__number">
                  01 <i>/ 03</i>
                </span>
                <h2>زیبایی، از انتخاب درست شروع می‌شود.</h2>
                <p>
                  محصولات آرایشی و مراقبتی را با نگاهی دقیق‌تر کشف کنید؛
                  از اولین نگاه تا انتخاب نهایی.
                </p>
              </article>

              <article
                className="fbl-motion-experience__scene"
                data-motion-scene
              >
                <span className="fbl-motion-experience__number">
                  02 <i>/ 03</i>
                </span>
                <h2>هر جزئیات، بخشی از یک انتخاب بهتر.</h2>
                <p>
                  تصاویر و اطلاعات محصولات را بررسی کنید و با شناخت
                  بیشتری سراغ گزینه مناسب خود بروید.
                </p>
              </article>

              <article
                className="fbl-motion-experience__scene"
                data-motion-scene
              >
                <span className="fbl-motion-experience__number">
                  03 <i>/ 03</i>
                </span>
                <h2>انتخابی نزدیک به سلیقه شما.</h2>
                <p>
                  ویترین فاطمه بیوتی لند را ببینید و محصول موردنظرتان
                  را در میان انتخاب‌های فروشگاه پیدا کنید.
                </p>
              </article>
            </div>

            <div className="fbl-motion-experience__footer">
              <Link
                href="/products"
                className="fbl-motion-experience__cta"
              >
                کشف محصولات
                <ArrowLeft size={17} aria-hidden="true" />
              </Link>

              <span className="fbl-motion-experience__scroll-label">
                SCROLL TO EXPLORE
                <ChevronDown size={15} aria-hidden="true" />
              </span>
            </div>
          </div>

          <div
            className="fbl-motion-experience__visual"
            aria-hidden="true"
          >
            <div className="fbl-motion-experience__halo" />
            <div className="fbl-motion-experience__orbit" />
            <div className="fbl-motion-experience__pedestal" />

            <div className="fbl-motion-experience__products">
              {products.slice(0, 3).map((product) => (
                <div
                  key={product.id}
                  className="fbl-motion-experience__product"
                  data-motion-product
                >
                  <SafeImage
                    src={product.image}
                    alt=""
                    width={720}
                    height={720}
                    sizes="(max-width: 899px) 42vw, 32vw"
                  />
                </div>
              ))}
            </div>

            <div className="fbl-motion-experience__visual-caption">
              <span>FATEMEH BEAUTY LAND</span>
              <strong>THE BEAUTY EDIT</strong>
            </div>

            <span className="fbl-motion-experience__spark fbl-motion-experience__spark--one" />
            <span className="fbl-motion-experience__spark fbl-motion-experience__spark--two" />
            <span className="fbl-motion-experience__spark fbl-motion-experience__spark--three" />
          </div>
        </div>
      </div>
    </section>
  );
}