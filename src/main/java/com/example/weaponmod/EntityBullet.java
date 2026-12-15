package com.example.weaponmod;

import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.projectile.EntityThrowable;
import net.minecraft.util.DamageSource;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.world.World;

public class EntityBullet extends EntityThrowable
{
    private float damage;
    private float knockback;
    private int lifetime = 0;
    private static final int MAX_LIFETIME = 100; // 5 seconds

    public EntityBullet(World world)
    {
        super(world);
    }

    public EntityBullet(World world, EntityLivingBase shooter, float damage, float knockback)
    {
        super(world, shooter);
        this.damage = damage;
        this.knockback = knockback;
    }

    @Override
    public void onUpdate()
    {
        super.onUpdate();
        if (!world.isRemote)
        {
            lifetime++;
            if (lifetime > MAX_LIFETIME) setDead();
        }
    }

    @Override
    protected void onImpact(RayTraceResult result)
    {
        if (result.entityHit != null)
        {
            result.entityHit.attackEntityFrom(DamageSource.causeThrownDamage(this, getThrower()), damage);
            // knockback along bullet motion
            double len = Math.sqrt(motionX * motionX + motionZ * motionZ);
            if (len > 0.0001D)
            {
                result.entityHit.addVelocity(motionX / len * knockback, 0.1D, motionZ / len * knockback);
                result.entityHit.velocityChanged = true;
            }
        }
        if (!world.isRemote)
        {
            setDead();
        }
    }

    @Override
    protected float getGravityVelocity()
    {
        return 0.03F; // bullet drop
    }
}
